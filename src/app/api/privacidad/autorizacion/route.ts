// GET  → estado de la autorización del titular.
// POST → registra una autorización o una revocatoria. La fecha y la versión las
//        pone el servidor; `versionMostrada` sólo sirve para detectar que el
//        titular leyó un texto que ya cambió (409).

import { z } from 'zod';

import { getDb } from '@/lib/db/client';
import {
  estadoConsentimiento,
  politicaVigente,
  registrarConsentimiento,
} from '@/lib/privacy/consentimiento';
import { resolverTitular } from '@/lib/privacy/contexto';
import { responder, responderError } from '@/lib/privacy/respuestas';
import { radicar, vistaTitular } from '@/lib/privacy/solicitudes';

export const dynamic = 'force-dynamic';
const RUTA = 'privacidad.autorizacion';

const Cuerpo = z.discriminatedUnion('accion', [
  z.object({
    accion: z.literal('otorgada'),
    // Literal true: una autorización sólo existe si el titular la marcó.
    acepta: z.literal(true),
    versionMostrada: z.string().max(48),
    canal: z.enum(['registro', 'ingreso', 'ajustes']),
  }),
  z.object({
    accion: z.literal('revocada'),
    correo: z.email().max(254).optional(),
    motivo: z.string().trim().max(2000).optional(),
  }),
]);

export async function GET() {
  try {
    const r = await resolverTitular();
    if (!r.ok) return r.response;
    return responder(await estadoConsentimiento(r.titular));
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
    const datos = cuerpo.data;

    if (datos.accion === 'otorgada') {
      const { version } = politicaVigente();
      if (datos.versionMostrada !== version) {
        return responder({ error: 'version_desactualizada', versionVigente: version }, 409);
      }
      const recibo = await registrarConsentimiento(r.titular, {
        accion: 'otorgada',
        canal: datos.canal,
        req,
      });
      return responder({ autorizacion: recibo }, 201);
    }

    // La revocatoria se registra y se tramita como reclamo, en una transacción:
    // no debe quedar una sin la otra.
    const { recibo, solicitud } = await getDb().transaction(async (tx) => ({
      recibo: await registrarConsentimiento(
        r.titular,
        { accion: 'revocada', canal: 'ajustes', req },
        tx,
      ),
      solicitud: await radicar(
        r.titular,
        {
          tipo: 'revocatoria',
          correo: datos.correo,
          descripcion: datos.motivo || 'Revocatoria de la autorización radicada desde la plataforma.',
        },
        { db: tx },
      ),
    }));
    return responder({ autorizacion: recibo, solicitud: vistaTitular(solicitud) }, 201);
  } catch (err) {
    return responderError(RUTA, err);
  }
}
