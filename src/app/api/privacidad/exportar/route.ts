// GET → descarga en JSON los datos del titular y de sus empresas.

import { resolverTitular } from '@/lib/privacy/contexto';
import { exportarDatos } from '@/lib/privacy/exportacion';
import { responderError, SIN_CACHE } from '@/lib/privacy/respuestas';
import { fechaBogota } from '@/lib/calendars/dias-habiles';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;
const RUTA = 'privacidad.exportar';

export async function GET() {
  try {
    const r = await resolverTitular();
    if (!r.ok) return r.response;

    const trozos = exportarDatos(r.titular);
    // El primer trozo se pide antes de responder: un fallo de base de datos
    // sale como 500 y no como una descarga vacía con 200.
    const primero = await trozos.next();
    const enc = new TextEncoder();
    let pendiente: string | null = primero.done ? '' : primero.value;
    const cuerpo = new ReadableStream<Uint8Array>({
      async pull(ctrl) {
        try {
          if (pendiente !== null) {
            ctrl.enqueue(enc.encode(pendiente));
            pendiente = null;
            return;
          }
          const { done, value } = await trozos.next();
          if (done) ctrl.close();
          else ctrl.enqueue(enc.encode(value));
        } catch (err) {
          console.error(`[${RUTA}]`, err instanceof Error ? err.message : 'error desconocido');
          ctrl.error(err);
        }
      },
      async cancel() {
        await trozos.return(undefined);
      },
    });
    return new Response(cuerpo, {
      headers: {
        ...SIN_CACHE,
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="mis-datos-${fechaBogota(new Date())}.json"`,
      },
    });
  } catch (err) {
    return responderError(RUTA, err);
  }
}
