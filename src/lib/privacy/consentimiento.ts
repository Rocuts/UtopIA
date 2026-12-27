// ---------------------------------------------------------------------------
// Prueba de la autorización del titular (Ley 1581 de 2012, arts. 9 y 17 b).
//
// La fecha, la versión y la huella del texto las fija el SERVIDOR. Cada cambio
// es una fila nueva: el historial no se edita.
// ---------------------------------------------------------------------------

import 'server-only';
import { createHash } from 'node:crypto';
import { desc } from 'drizzle-orm';

import { getDb } from '@/lib/db/client';
import { privacyConsents } from '@/lib/db/schema-privacy';
import { getClientIp } from '@/lib/security/rate-limit';
import { perteneceA, type Titular } from './contexto';
import { ENCARGADOS, FINALIDADES, seccionesPolitica, versionPolitica } from './politica';
import { leerResponsable, responsableCompleto } from './responsable';

export type CanalConsentimiento = 'registro' | 'ingreso' | 'ajustes';

export interface EstadoConsentimiento {
  /** 'ninguno': nunca autorizó. */
  estado: 'ninguno' | 'otorgada' | 'revocada';
  versionVigente: string;
  versionRegistrada: string | null;
  fecha: string | null;
  /** true si hay que pedirla: nunca autorizó, o la política cambió desde entonces. */
  pedir: boolean;
}

/** Versión y huella de lo que se muestra HOY en /privacidad. */
export function politicaVigente() {
  const responsable = leerResponsable();
  const texto = JSON.stringify({
    responsable,
    finalidades: FINALIDADES,
    encargados: ENCARGADOS,
    es: seccionesPolitica('es'),
    en: seccionesPolitica('en'),
  });
  return {
    version: versionPolitica(responsable),
    sha256: createHash('sha256').update(texto).digest('hex'),
    responsableIdentificado: responsableCompleto(responsable),
  };
}

export async function estadoConsentimiento(t: Titular): Promise<EstadoConsentimiento> {
  const { version } = politicaVigente();
  const [ultima] = await getDb()
    .select()
    .from(privacyConsents)
    .where(perteneceA(t, privacyConsents))
    .orderBy(desc(privacyConsents.createdAt))
    .limit(1);
  if (!ultima) {
    return { estado: 'ninguno', versionVigente: version, versionRegistrada: null, fecha: null, pedir: true };
  }
  const estado = ultima.accion === 'revocada' ? 'revocada' : 'otorgada';
  return {
    estado,
    versionVigente: version,
    versionRegistrada: ultima.politicaVersion,
    fecha: ultima.createdAt.toISOString(),
    // Quien revocó ya decidió: no se le vuelve a preguntar en cada ingreso.
    pedir: estado === 'otorgada' && ultima.politicaVersion !== version,
  };
}

type Ejecutor = Pick<ReturnType<typeof getDb>, 'insert'>;

export async function registrarConsentimiento(
  t: Titular,
  datos: { accion: 'otorgada' | 'revocada'; canal: CanalConsentimiento; req: Request },
  db: Ejecutor = getDb(),
): Promise<{ id: string; version: string; fecha: string }> {
  const vigente = politicaVigente();
  const [fila] = await db
    .insert(privacyConsents)
    .values({
      workspaceId: t.workspaceIds[0] ?? null,
      userId: t.usuario?.id ?? null,
      titularCorreo: t.usuario?.email ?? null,
      accion: datos.accion,
      politicaVersion: vigente.version,
      politicaSha256: vigente.sha256,
      responsableIdentificado: vigente.responsableIdentificado,
      finalidades: FINALIDADES.map((f) => f.id),
      canal: datos.canal,
      ip: getClientIp(datos.req).slice(0, 64),
      userAgent: datos.req.headers.get('user-agent')?.slice(0, 512) ?? null,
    })
    .returning();
  return { id: fila.id, version: fila.politicaVersion, fecha: fila.createdAt.toISOString() };
}
