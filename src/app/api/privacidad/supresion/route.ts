// GET  → vista previa: qué se suprime y qué se conserva. No cambia nada.
// POST → paso 1: radica la solicitud de supresión. No borra nada.
// La ejecución está en ./ejecutar.

import { z } from 'zod';

import { resolverTitular } from '@/lib/privacy/contexto';
import { responder, responderError } from '@/lib/privacy/respuestas';
import { FRASE_CONFIRMACION, solicitarSupresion, vistaPrevia } from '@/lib/privacy/supresion';

export const dynamic = 'force-dynamic';
const RUTA = 'privacidad.supresion';

const Cuerpo = z.object({
  nombre: z.string().trim().max(160).optional(),
  correo: z.email().max(254).optional(),
});

export async function GET() {
  try {
    const r = await resolverTitular();
    if (!r.ok) return r.response;
    return responder(await vistaPrevia(r.titular));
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
    const solicitud = await solicitarSupresion(r.titular, cuerpo.data);
    return responder(
      {
        solicitud,
        vistaPrevia: await vistaPrevia(r.titular),
        // Sin cuenta no hay ejecución inmediata: la atiende una persona.
        ejecutable: r.titular.usuario !== null,
        frase: FRASE_CONFIRMACION,
      },
      201,
    );
  } catch (err) {
    return responderError(RUTA, err);
  }
}
