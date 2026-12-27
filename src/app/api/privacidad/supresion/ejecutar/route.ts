// POST → paso 2: ejecuta la supresión ya radicada. Irreversible.
//
// Exige sesión iniciada (leída de la base, no de la copia en la cookie), el id
// de la solicitud, la frase exacta y el reconocimiento de lo que se conserva.

import { z } from 'zod';

import { resolverTitular } from '@/lib/privacy/contexto';
import { responder, responderError } from '@/lib/privacy/respuestas';
import { ejecutarSupresion } from '@/lib/privacy/supresion';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const Cuerpo = z.object({
  solicitudId: z.uuid(),
  frase: z.string().max(80),
  entiendeRetencion: z.literal(true),
  cerrarCuenta: z.boolean(),
});

export async function POST(req: Request) {
  try {
    const r = await resolverTitular({ estricto: true });
    if (!r.ok) return r.response;
    const cuerpo = Cuerpo.safeParse(await req.json().catch(() => null));
    if (!cuerpo.success) return responder({ error: 'cuerpo_invalido' }, 400);
    return responder({ solicitud: await ejecutarSupresion(r.titular, cuerpo.data) });
  } catch (err) {
    return responderError('privacidad.supresion.ejecutar', err);
  }
}
