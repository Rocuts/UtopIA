// GET  → solicitudes del titular con su vencimiento.
// POST → radica una consulta o un reclamo.

import { z } from 'zod';

import { resolverTitular } from '@/lib/privacy/contexto';
import { responder, responderError } from '@/lib/privacy/respuestas';
import { listarDelTitular, radicar, vistaTitular } from '@/lib/privacy/solicitudes';

export const dynamic = 'force-dynamic';
const RUTA = 'privacidad.solicitudes';

const Cuerpo = z.object({
  tipo: z.enum(['consulta', 'reclamo']),
  nombre: z.string().trim().max(160).optional(),
  /** Sólo se usa en la fase anónima; con sesión manda el de la cuenta. */
  correo: z.email().max(254).optional(),
  descripcion: z.string().trim().min(10).max(4000),
});

export async function GET() {
  try {
    const r = await resolverTitular();
    if (!r.ok) return r.response;
    return responder({
      solicitudes: await listarDelTitular(r.titular),
      // La interfaz pide el correo de respuesta sólo si no hay cuenta.
      conCuenta: r.titular.usuario !== null,
    });
  } catch (err) {
    return responderError(RUTA, err);
  }
}

export async function POST(req: Request) {
  try {
    const r = await resolverTitular();
    if (!r.ok) return r.response;
    const cuerpo = Cuerpo.safeParse(await req.json().catch(() => null));
    if (!cuerpo.success) return responder({ error: 'cuerpo_invalido' }, 400);
    const solicitud = await radicar(r.titular, cuerpo.data);
    return responder({ solicitud: vistaTitular(solicitud) }, 201);
  } catch (err) {
    return responderError(RUTA, err);
  }
}
