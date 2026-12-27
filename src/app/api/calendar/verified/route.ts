/**
 * GET /api/calendar/verified?year=YYYY
 *
 * Devuelve los plazos tributarios de un año; sin `year`, los del año en curso en
 * Colombia. Mire `verified` y `estado` de cada fila: pueden ser fechas
 * calculadas. Un año sin calendario responde `source: 'none'` y lista vacía.
 * Wrapper sobre `getVerifiedNational()` exposed para que Client Components
 * (ej. `ExecutiveDashboard`) puedan consumir el calendario sin romper el
 * bundling con la cadena `pg → tls/dns/net` (ver Ola 2 build fix).
 *
 * Read-only, sin auth — los plazos son data pública.
 */
import { NextResponse } from 'next/server';
import { anioBogota } from '@/data/calendars/vigencia';
import { getVerifiedNational } from '@/lib/calendars/source';

export const maxDuration = 30;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const yearParam = searchParams.get('year');
    const year = yearParam ? Number(yearParam) : anioBogota();

    if (!Number.isInteger(year) || year < 2020 || year > 2030) {
      return NextResponse.json(
        { error: 'Invalid year. Must be integer between 2020 and 2030.' },
        { status: 400 },
      );
    }

    const verified = await getVerifiedNational(year);
    return NextResponse.json(verified, {
      headers: {
        // Sin `year` la respuesta depende de la fecha: una caché larga serviría
        // el año anterior después del 1 de enero.
        'Cache-Control': yearParam
          ? 's-maxage=3600, stale-while-revalidate=86400'
          : 's-maxage=60',
      },
    });
  } catch (err) {
    console.error('[api/calendar/verified] error', err);
    return NextResponse.json(
      { source: 'none', deadlines: [], error: 'internal' },
      { status: 500 },
    );
  }
}
