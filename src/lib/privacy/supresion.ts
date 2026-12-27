// ---------------------------------------------------------------------------
// Supresión de datos (Ley 1581 de 2012, art. 8 lit. e; Decreto 1377/2013, art. 9).
//
// Dos pasos: se radica la solicitud con una vista previa, y sólo se ejecuta con
// el id de esa solicitud y una frase escrita a mano. Los libros, soportes e
// informes con deber legal de conservación NO se tocan: se informa cuántos son,
// la norma y hasta cuándo.
// ---------------------------------------------------------------------------

import 'server-only';
import { and, count, eq, inArray, max, ne } from 'drizzle-orm';

import { getDb } from '@/lib/db/client';
import {
  authAccounts,
  authSessions,
  authSubscriptions,
  authUsers,
  authVerifications,
  systemActivityLog,
  workspaces,
} from '@/lib/db/schema';
import { privacyRequests, type ResultadoSupresion } from '@/lib/db/schema-privacy';
import { perteneceA, type Titular } from './contexto';
import { radicar, SolicitudError, vistaTitular, type SolicitudTitular } from './solicitudes';
import { catalogoPresente, filtroEmpresas } from './tablas';

export const FRASE_CONFIRMACION = 'SUPRIMIR MIS DATOS';
const ANIOS_CONSERVACION = 10;
/** Estados de Stripe en los que ya no se cobra nada. */
const SUSCRIPCION_TERMINADA = new Set(['canceled', 'incomplete_expired']);

export interface VistaPreviaSupresion {
  seSuprime: Array<{ dato: string; registros: number }>;
  seConserva: Array<{ dato: string; registros: number; motivo: string }>;
  /** Diez años desde el último asiento o documento. null si no hay fechas. */
  conservarAlMenosHasta: string | null;
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];
type Lector = Pick<Tx, 'select' | 'execute'>;

function sumarAnios(fecha: string, anios: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + anios);
  return d.toISOString().slice(0, 10);
}

async function inventarioRetenido(db: Lector, ids: string[]) {
  const seConserva: VistaPreviaSupresion['seConserva'] = [];
  let ultima: string | null = null;
  for (const e of await catalogoPresente(db)) {
    if (e.accion !== 'retener') continue;
    const [fila] = await db
      .select({ registros: count(), ...(e.fecha ? { ultima: max(e.fecha) } : {}) })
      .from(e.tabla)
      .where(filtroEmpresas(e, ids));
    if (fila.registros === 0) continue;
    seConserva.push({ dato: e.dato, registros: fila.registros, motivo: e.motivo ?? '' });
    const valor = (fila as { ultima?: Date | string | null }).ultima;
    if (valor) {
      const dia = new Date(valor).toISOString().slice(0, 10);
      if (!ultima || dia > ultima) ultima = dia;
    }
  }
  return {
    seConserva,
    conservarAlMenosHasta: ultima ? sumarAnios(ultima, ANIOS_CONSERVACION) : null,
  };
}

export async function vistaPrevia(t: Titular): Promise<VistaPreviaSupresion> {
  const ids = t.workspaceIds;
  if (ids.length === 0) return { seSuprime: [], seConserva: [], conservarAlMenosHasta: null };
  const db = getDb();
  const seSuprime: VistaPreviaSupresion['seSuprime'] = [];
  for (const e of await catalogoPresente(db)) {
    if (e.accion !== 'suprimir') continue;
    const [{ registros }] = await db
      .select({ registros: count() })
      .from(e.tabla)
      .where(filtroEmpresas(e, ids));
    if (registros > 0) seSuprime.push({ dato: e.dato, registros });
  }
  return { seSuprime, ...(await inventarioRetenido(db, ids)) };
}

/** Paso 1: radica (o recupera la que ya estaba abierta). No borra nada. */
export async function solicitarSupresion(
  t: Titular,
  datos: { nombre?: string | null; correo?: string | null },
): Promise<SolicitudTitular> {
  const [abierta] = await getDb()
    .select()
    .from(privacyRequests)
    .where(
      and(
        perteneceA(t, privacyRequests),
        eq(privacyRequests.tipo, 'supresion'),
        ne(privacyRequests.estado, 'respondida'),
      ),
    )
    .limit(1);
  if (abierta) return vistaTitular(abierta);
  return vistaTitular(
    await radicar(t, {
      ...datos,
      tipo: 'supresion',
      descripcion: 'Solicitud de supresión de datos radicada desde la plataforma.',
    }),
  );
}

async function cerrarCuenta(tx: Tx, usuario: NonNullable<Titular['usuario']>) {
  const suscripciones = await tx
    .select({ estado: authSubscriptions.status })
    .from(authSubscriptions)
    .where(eq(authSubscriptions.referenceId, usuario.id));
  if (suscripciones.some((s) => !SUSCRIPCION_TERMINADA.has(s.estado ?? ''))) {
    throw new SolicitudError(
      'suscripcion_activa',
      409,
      'Tiene una suscripción vigente. Cancélela antes de cerrar la cuenta.',
    );
  }
  await tx.delete(authSessions).where(eq(authSessions.userId, usuario.id));
  await tx.delete(authAccounts).where(eq(authAccounts.userId, usuario.id));
  await tx.delete(authVerifications).where(eq(authVerifications.identifier, usuario.email));
  // La fila se seudonimiza en vez de borrarse: con ella se iría el vínculo de la
  // empresa, y los libros conservados quedarían sin dueño.
  await tx
    .update(authUsers)
    .set({
      name: 'Titular suprimido',
      displayName: null,
      image: null,
      email: `suprimido-${usuario.id.toLowerCase()}@titular.invalid`,
      emailVerified: false,
      updatedAt: new Date(),
    })
    .where(eq(authUsers.id, usuario.id));
}

/** Paso 2: ejecuta. Todo o nada, y una sola vez por solicitud. */
export async function ejecutarSupresion(
  t: Titular,
  datos: { solicitudId: string; frase: string; cerrarCuenta: boolean },
  ahora = new Date(),
): Promise<SolicitudTitular> {
  const { usuario, workspaceIds: ids } = t;
  if (!usuario) {
    throw new SolicitudError(
      'requiere_cuenta',
      403,
      'La supresión inmediata exige una sesión iniciada. Su solicitud queda radicada y la atiende una persona.',
    );
  }
  if (datos.frase !== FRASE_CONFIRMACION) {
    throw new SolicitudError('frase_incorrecta', 400, 'La frase de confirmación no coincide.');
  }

  return getDb().transaction(async (tx) => {
    // El bloqueo de fila serializa dos confirmaciones simultáneas: la segunda
    // encuentra la solicitud ya respondida.
    const [solicitud] = await tx
      .select()
      .from(privacyRequests)
      .where(
        and(
          eq(privacyRequests.id, datos.solicitudId),
          eq(privacyRequests.tipo, 'supresion'),
          perteneceA(t, privacyRequests),
        ),
      )
      .for('update');
    if (!solicitud) throw new SolicitudError('no_encontrada', 404, 'No existe esa solicitud.');
    if (solicitud.estado === 'respondida') {
      throw new SolicitudError('ya_respondida', 409, 'Esa solicitud ya se ejecutó o se respondió.');
    }

    const suprimido: Record<string, number> = {};
    if (ids.length > 0) {
      for (const e of await catalogoPresente(tx)) {
        if (e.accion !== 'suprimir') continue;
        const r = await tx.delete(e.tabla).where(filtroEmpresas(e, ids));
        if (r.rowCount) suprimido[e.dato] = r.rowCount;
      }
    }
    // Actividad del usuario que no quedó asociada a ninguna empresa.
    const sueltas = await tx
      .delete(systemActivityLog)
      .where(eq(systemActivityLog.userId, usuario.id));
    if (sueltas.rowCount) {
      suprimido['Registro de actividad'] = (suprimido['Registro de actividad'] ?? 0) + sueltas.rowCount;
    }

    const { seConserva, conservarAlMenosHasta } = ids.length
      ? await inventarioRetenido(tx, ids)
      : { seConserva: [], conservarAlMenosHasta: null };
    if (ids.length > 0 && seConserva.length === 0) {
      // Sin libros que identificar, la ficha de la empresa tampoco se necesita.
      await tx
        .update(workspaces)
        .set({
          nit: null,
          name: null,
          representanteLegalNombre: null,
          revisorFiscalNombre: null,
          revisorFiscalTp: null,
          contadorPublicoNombre: null,
          contadorPublicoTp: null,
          empleadorBeneficiario114_1: null,
          updatedAt: ahora,
        })
        .where(inArray(workspaces.id, ids));
      suprimido['Ficha de la empresa'] = ids.length;
    }
    if (datos.cerrarCuenta) await cerrarCuenta(tx, usuario);

    const resultado: ResultadoSupresion = {
      ejecutadaEn: ahora.toISOString(),
      cuentaCerrada: datos.cerrarCuenta,
      suprimido,
      retenido: seConserva,
      conservarAlMenosHasta,
    };
    const [final] = await tx
      .update(privacyRequests)
      .set({
        estado: 'respondida',
        respuesta: seConserva.length
          ? 'Suprimimos los datos sin deber legal de conservación. El detalle indica qué se conserva y por qué.'
          : 'Suprimimos todos los datos de su empresa. Conservamos la prueba de su autorización y de este trámite.',
        resultado,
        respondidaAt: ahora,
        updatedAt: ahora,
      })
      .where(eq(privacyRequests.id, solicitud.id))
      .returning();
    return vistaTitular(final);
  });
}
