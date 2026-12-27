/**
 * CRON — Calendar Sync (DIAN)
 * ===========================
 * Schedule:  0 11 * * *  (UTC)  ≡  06:00 COT (Bogotá UTC-5, sin DST)
 * Auth:      Vercel Cron envía `Authorization: Bearer ${CRON_SECRET}`.
 * Persist:   Postgres (Neon) — tabla `verifiedCalendars`.
 *
 * Flow:
 *   1. Verifica auth — sin CRON_SECRET o bearer incorrecto → 401.
 *   2. Toma el año en curso en Bogotá. Si el scraper no tiene comunicado oficial
 *      de ese año, responde `sin_fuente_oficial` y no escribe: la app sirve el
 *      calendario calculado de src/data/calendars.
 *   3. Llama scrapeDIANCalendar(año) — devuelve { deadlines, source, sourceUrl, hash }.
 *   4. Compara hash con la última row persistida (ese año, slug='national'):
 *        - hash idéntico → solo refresh `lastVerifiedAt` (la fuente sigue viva).
 *        - hash distinto → INSERT nueva row (mantenemos historial completo) e
 *          invalidación de la caché de lectura de esta instancia.
 *   5. Reporta acción + duración para telemetría/observability.
 *
 * Failure modes:
 *   - scraper_failed (502) → DIAN inalcanzable o cambió formato.
 *   - internal_error (500) → fallo en DB / runtime.
 *
 * Dependencias del sprint (creadas por agentes paralelos):
 *   - src/lib/scrapers/dian-scraper.ts  → scrapeDIANCalendar()
 *   - src/lib/db/schema.ts              → tabla verifiedCalendars
 */

import type { NextRequest } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { verifiedCalendars } from '@/lib/db/schema';
import { anioBogota } from '@/data/calendars/vigencia';
import { invalidateCache } from '@/lib/calendars/source';
import { ANIOS_CON_COMUNICADO, scrapeDIANCalendar } from '@/lib/scrapers/dian-scraper';
import { checkCronAuth } from '@/lib/security/cron-auth';

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  // Auth — Vercel Cron envía Authorization: Bearer ${CRON_SECRET}.
  // Si CRON_SECRET no está provisionado, fallar cerrado. Comparación en
  // tiempo constante vía helper compartido (antes `!==` de strings).
  const authError = checkCronAuth(req);
  if (authError) return authError;

  const startedAt = Date.now();

  try {
    const year = anioBogota();
    if (!ANIOS_CON_COMUNICADO.includes(year)) {
      console.warn(`[cron.calendar-sync] sin comunicado DIAN configurado para ${year}`);
      return Response.json({
        ok: true,
        action: 'sin_fuente_oficial',
        year,
        durationMs: Date.now() - startedAt,
      });
    }

    const scraped = await scrapeDIANCalendar(year);
    if (!scraped) {
      console.error(
        '[cron.calendar-sync] scraping failed — DIAN source unreachable or format changed',
      );
      return Response.json(
        { ok: false, reason: 'scraper_failed', durationMs: Date.now() - startedAt },
        { status: 502 },
      );
    }

    const db = getDb();

    // Última row persistida para este año/slug.
    const lastRow = await db
      .select({
        id: verifiedCalendars.id,
        decreeHash: verifiedCalendars.decreeHash,
      })
      .from(verifiedCalendars)
      .where(
        and(eq(verifiedCalendars.year, year), eq(verifiedCalendars.slug, 'national')),
      )
      .orderBy(desc(verifiedCalendars.lastVerifiedAt))
      .limit(1);

    // Hash idéntico — la fuente no cambió. Solo refresh `lastVerifiedAt`
    // para confirmar que el cron sigue corriendo y la fuente sigue viva.
    if (lastRow.length > 0 && lastRow[0].decreeHash === scraped.hash) {
      await db
        .update(verifiedCalendars)
        .set({ lastVerifiedAt: new Date() })
        .where(eq(verifiedCalendars.id, lastRow[0].id));

      return Response.json({
        ok: true,
        action: 'refreshed',
        deadlines: scraped.deadlines.length,
        durationMs: Date.now() - startedAt,
      });
    }

    // Hash distinto (o primera vez) — insertar nueva row (historial inmutable).
    await db.insert(verifiedCalendars).values({
      year,
      slug: 'national',
      decreeNumber: 'Decreto 2229 de 2023',
      decreeHash: scraped.hash,
      payload: scraped.deadlines,
      source: scraped.source,
      sourceUrl: scraped.sourceUrl,
    });
    // Esta instancia sirve ya la fila nueva; las demás, al vencer su caché (1 h).
    invalidateCache();

    return Response.json({
      ok: true,
      action: 'inserted',
      deadlines: scraped.deadlines.length,
      hash: scraped.hash.slice(0, 12),
      durationMs: Date.now() - startedAt,
    });
  } catch (err) {
    console.error('[cron.calendar-sync] failed:', err);
    return Response.json(
      {
        ok: false,
        reason: 'internal_error',
        error: String(err),
        durationMs: Date.now() - startedAt,
      },
      { status: 500 },
    );
  }
}
