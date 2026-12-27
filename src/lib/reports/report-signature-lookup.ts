import 'server-only';
import { hayBase } from '@/lib/config/modo-sin-base';
import { and, eq, sql } from 'drizzle-orm';

import { getDb } from '@/lib/db/client';
import { reports } from '@/lib/db/schema';
import { FINANCIAL_REPORT_KIND } from './financial-report-version';
import { readStoredSignature, type StoredSignature } from './report-signature';

// ---------------------------------------------------------------------------
// Consulta pública de la firma de una versión
// ---------------------------------------------------------------------------
// Lectura de `reports` sin workspace de sesión (la otra es la del recibo de un
// archivo, file-receipt-store.ts): la hace un tercero que tiene el documento.
// Por eso:
//   - exige id Y huella (completa o el prefijo de 72 bits del código) en la
//     misma condición SQL: un id correcto con otra huella es indistinguible de
//     un id inexistente;
//   - sólo proyecta la huella y la declaración firmada, que no lleva nombre,
//     NIT ni cifras. Ni el informe ni el workspace salen de la base.
// ---------------------------------------------------------------------------

export type PublicSignatureLookup =
  | { ok: true; stored: StoredSignature }
  | { ok: false; reason: 'not_found' | 'unavailable' };

/** `hash`: huella completa (64 hex) o el prefijo que lleva el código (18 hex). */
export async function lookupReportSignature(args: {
  reportId: string;
  hash: string;
}): Promise<PublicSignatureLookup> {
  if (!hayBase()) return { ok: false, reason: 'unavailable' };
  if (!/^(?:[0-9a-f]{18}|[0-9a-f]{64})$/.test(args.hash)) return { ok: false, reason: 'not_found' };
  try {
    const [row] = await getDb()
      .select({
        reportHash: sql<string>`${reports.data}->>'reportHash'`,
        signature: sql<unknown>`${reports.data}->'signature'`,
      })
      .from(reports)
      .where(
        and(
          eq(reports.id, args.reportId),
          eq(reports.kind, FINANCIAL_REPORT_KIND),
          sql`left(${reports.data}->>'reportHash', ${args.hash.length}::int) = ${args.hash}`,
        ),
      )
      .limit(1);
    if (!row) return { ok: false, reason: 'not_found' };
    return {
      ok: true,
      stored: readStoredSignature({ reportId: args.reportId, reportHash: row.reportHash }, row.signature),
    };
  } catch (err) {
    // El mensaje del driver puede llevar los parámetros de la consulta.
    console.error('[reports/report-signature-lookup] lectura fallida:', err instanceof Error ? err.name : 'unknown');
    return { ok: false, reason: 'unavailable' };
  }
}
