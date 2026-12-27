// scripts/seed-verified-calendar.ts
//
// Carga en `verified_calendars` el calendario nacional de cada año disponible,
// sin esperar al cron.
//
//   2026 → scraper: valida que el comunicado de la DIAN siga publicado.
//   2027 → generador del Decreto 2229 de 2023 (sin comunicado anual todavía).
//
// Las filas llevan `verified: false`: son fechas calculadas en ambos casos.
//
// Uso:
//   npm run db:seed-calendar            # todos los años
//   npm run db:seed-calendar -- 2027    # sólo 2027
//
// Cada ejecución inserta una fila por año y `getVerifiedNational()` lee la más
// reciente. Vuelva a ejecutarlo si cambian los datos de src/data/calendars: la
// tabla tiene prioridad sobre el dataset estático.

import { createHash } from 'node:crypto';
import { getDb } from '@/lib/db/client';
import { verifiedCalendars } from '@/lib/db/schema';
import { ANIOS_CON_CALENDARIO, getNationalDeadlines } from '@/data/calendars';
import type { NationalDeadline } from '@/data/calendars/types';
import { ANIOS_CON_COMUNICADO, scrapeDIANCalendar } from '@/lib/scrapers/dian-scraper';

interface Carga {
  deadlines: NationalDeadline[];
  source: string;
  sourceUrl: string;
  hash: string;
}

async function obtener(year: number): Promise<Carga | null> {
  if (ANIOS_CON_COMUNICADO.includes(year)) return scrapeDIANCalendar(year);
  const deadlines = getNationalDeadlines(undefined, year);
  if (deadlines.length === 0) return null;
  return {
    deadlines,
    source: 'calculado-decreto-2229',
    sourceUrl: 'https://normograma.dian.gov.co/dian/compilacion/docs/decreto_2229_2023.htm',
    hash: createHash('sha256').update(JSON.stringify(deadlines)).digest('hex'),
  };
}

async function main() {
  const pedidos = process.argv.slice(2).map(Number);
  const years = pedidos.length > 0 ? pedidos : ANIOS_CON_CALENDARIO;
  let fallos = 0;

  for (const year of years) {
    const carga = await obtener(year);
    if (!carga) {
      console.error(`${year}: sin calendario (año no soportado, o la fuente de la DIAN no respondió).`);
      fallos += 1;
      continue;
    }
    const [fila] = await getDb()
      .insert(verifiedCalendars)
      .values({
        year,
        slug: 'national',
        decreeNumber: 'Decreto 2229 de 2023',
        decreeHash: carga.hash,
        payload: carga.deadlines,
        source: carga.source,
        sourceUrl: carga.sourceUrl,
      })
      .returning({ id: verifiedCalendars.id });
    console.log(`${year}: ${carga.deadlines.length} vencimientos desde ${carga.source} (fila ${fila?.id ?? 'desconocida'}).`);
  }

  if (fallos > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
