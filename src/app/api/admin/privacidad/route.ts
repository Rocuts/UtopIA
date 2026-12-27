// GET   → solicitudes de titulares ordenadas por vencimiento (?todas=1 incluye
//         las respondidas).
// PATCH → tramitar, prorrogar (una vez, dentro del plazo legal) o responder.
// Seguridad: igual que /api/admin/* — header x-admin-token; sin env, 503.

import { z } from 'zod';

import { esFechaIso } from '@/lib/calendars/dias-habiles';
import { responder, responderError } from '@/lib/privacy/respuestas';
import { gestionar, listarParaAdmin } from '@/lib/privacy/solicitudes';
import { checkAdminToken } from '@/lib/security/admin-auth';

export const dynamic = 'force-dynamic';
const RUTA = 'admin.privacidad';

const Cuerpo = z.intersection(
  z.object({ id: z.uuid() }),
  z.discriminatedUnion('accion', [
    z.object({ accion: z.literal('tramitar') }),
    z.object({
      accion: z.literal('prorrogar'),
      hasta: z.string().refine(esFechaIso),
      motivo: z.string().trim().min(10).max(2000),
    }),
    z.object({ accion: z.literal('responder'), respuesta: z.string().trim().min(10).max(8000) }),
  ]),
);

export async function GET(req: Request) {
  const denegado = checkAdminToken(req);
  if (denegado) return denegado;
  try {
    const incluirRespondidas = new URL(req.url).searchParams.get('todas') === '1';
    return responder({ solicitudes: await listarParaAdmin({ incluirRespondidas }) });
  } catch (err) {
    return responderError(RUTA, err);
  }
}

export async function PATCH(req: Request) {
  const denegado = checkAdminToken(req);
  if (denegado) return denegado;
  try {
    const cuerpo = Cuerpo.safeParse(await req.json().catch(() => null));
    if (!cuerpo.success) return responder({ error: 'cuerpo_invalido' }, 400);
    const { id, ...cambio } = cuerpo.data;
    return responder({ solicitud: await gestionar(id, cambio) });
  } catch (err) {
    return responderError(RUTA, err);
  }
}
