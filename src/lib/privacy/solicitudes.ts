// ---------------------------------------------------------------------------
// Consultas, reclamos, revocatorias y supresiones (Ley 1581, arts. 14 y 15).
// ---------------------------------------------------------------------------

import 'server-only';
import { randomInt } from 'node:crypto';
import { and, asc, count, desc, eq, ne } from 'drizzle-orm';

import { esDiaHabilLaboral } from '@/data/calendars/festivos';
import {
  fechaBogota,
  restarDiasHabiles,
  vencimientoLey1581,
  type TipoTramite,
} from '@/lib/calendars/dias-habiles';
import { getDb } from '@/lib/db/client';
import { privacyRequests, type PrivacyRequest } from '@/lib/db/schema-privacy';
import { perteneceA, type Titular } from './contexto';

/** Trámites abiertos por titular: evita que se use la radicación como spam. */
export const MAX_ABIERTAS = 20;

export class SolicitudError extends Error {
  constructor(
    readonly codigo: string,
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// Sin 0/O ni 1/I/L: el radicado se dicta por teléfono.
const ALFABETO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

function nuevoRadicado(dia: string): string {
  const sufijo = Array.from({ length: 6 }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');
  return `PD-${dia.replaceAll('-', '')}-${sufijo}`;
}

type Ejecutor = Pick<ReturnType<typeof getDb>, 'insert' | 'select'>;

export async function radicar(
  t: Titular,
  datos: { tipo: TipoTramite; nombre?: string | null; correo?: string | null; descripcion: string },
  { db = getDb() as Ejecutor, ahora = new Date() } = {},
): Promise<PrivacyRequest> {
  // Con sesión manda el correo de la cuenta, no el que envíe el cliente.
  const correo = t.usuario?.email ?? datos.correo;
  if (!correo) throw new SolicitudError('correo_requerido', 400, 'Falta el correo de respuesta.');

  const [{ abiertas }] = await db
    .select({ abiertas: count() })
    .from(privacyRequests)
    .where(and(perteneceA(t, privacyRequests), ne(privacyRequests.estado, 'respondida')));
  if (abiertas >= MAX_ABIERTAS) {
    throw new SolicitudError('demasiadas_abiertas', 429, 'Ya tiene el máximo de solicitudes en trámite.');
  }

  const dia = fechaBogota(ahora);
  const [fila] = await db
    .insert(privacyRequests)
    .values({
      radicado: nuevoRadicado(dia),
      workspaceId: t.workspaceIds[0] ?? null,
      userId: t.usuario?.id ?? null,
      tipo: datos.tipo,
      titularNombre: t.usuario?.name || datos.nombre || null,
      titularCorreo: correo,
      descripcion: datos.descripcion,
      recibidaAt: ahora,
      venceEl: vencimientoLey1581(datos.tipo, dia).venceEl,
    })
    .returning();
  return fila;
}

/** Lo que ve el titular: sin ids de empresa ni de usuario. */
export function vistaTitular(r: PrivacyRequest) {
  return {
    id: r.id,
    radicado: r.radicado,
    tipo: r.tipo,
    descripcion: r.descripcion,
    estado: r.estado,
    recibidaAt: r.recibidaAt.toISOString(),
    venceEl: r.venceEl,
    prorrogaHasta: r.prorrogaHasta,
    prorrogaMotivo: r.prorrogaMotivo,
    respondidaAt: r.respondidaAt?.toISOString() ?? null,
    respuesta: r.respuesta,
    resultado: r.resultado,
  };
}
export type SolicitudTitular = ReturnType<typeof vistaTitular>;

export async function listarDelTitular(t: Titular): Promise<SolicitudTitular[]> {
  const filas = await getDb()
    .select()
    .from(privacyRequests)
    .where(perteneceA(t, privacyRequests))
    .orderBy(desc(privacyRequests.recibidaAt))
    .limit(200);
  return filas.map(vistaTitular);
}

// ── Administración ──────────────────────────────────────────────────────────

export function vistaAdmin(r: PrivacyRequest, hoy: string) {
  const limite = r.prorrogaHasta ?? r.venceEl;
  const abierta = r.estado !== 'respondida';
  return {
    ...vistaTitular(r),
    titularNombre: r.titularNombre,
    titularCorreo: r.titularCorreo,
    limite,
    diasHabilesRestantes: abierta ? restarDiasHabiles(hoy, limite) : null,
    vencida: abierta && hoy > limite,
    prorrogaMaxima: vencimientoLey1581(r.tipo as TipoTramite, fechaBogota(r.recibidaAt)).prorrogaMaxima,
  };
}
export type SolicitudAdmin = ReturnType<typeof vistaAdmin>;

export async function listarParaAdmin({ incluirRespondidas = false, ahora = new Date() } = {}) {
  const filas = await getDb()
    .select()
    .from(privacyRequests)
    .where(incluirRespondidas ? undefined : ne(privacyRequests.estado, 'respondida'))
    .orderBy(asc(privacyRequests.venceEl))
    .limit(500);
  const hoy = fechaBogota(ahora);
  return filas
    .map((f) => vistaAdmin(f, hoy))
    .sort((a, b) => Number(a.respondidaAt !== null) - Number(b.respondidaAt !== null) || a.limite.localeCompare(b.limite));
}

export type AccionAdmin =
  | { accion: 'tramitar' }
  | { accion: 'prorrogar'; hasta: string; motivo: string }
  | { accion: 'responder'; respuesta: string };

export async function gestionar(
  id: string,
  cambio: AccionAdmin,
  ahora = new Date(),
): Promise<SolicitudAdmin> {
  const hoy = fechaBogota(ahora);
  return getDb().transaction(async (tx) => {
    const [r] = await tx
      .select()
      .from(privacyRequests)
      .where(eq(privacyRequests.id, id))
      .for('update');
    if (!r) throw new SolicitudError('no_encontrada', 404, 'No existe esa solicitud.');
    if (r.estado === 'respondida') {
      throw new SolicitudError('ya_respondida', 409, 'La solicitud ya fue respondida.');
    }

    let set: Partial<typeof privacyRequests.$inferInsert>;
    if (cambio.accion === 'tramitar') {
      set = { estado: 'en_tramite' };
    } else if (cambio.accion === 'responder') {
      set = { estado: 'respondida', respuesta: cambio.respuesta, respondidaAt: ahora };
    } else {
      const { prorrogaMaxima } = vencimientoLey1581(r.tipo as TipoTramite, fechaBogota(r.recibidaAt));
      if (r.prorrogaHasta) throw new SolicitudError('ya_prorrogada', 409, 'La ley permite una sola prórroga.');
      // Prorrogar después del vencimiento ocultaría el incumplimiento.
      if (hoy > r.venceEl) throw new SolicitudError('plazo_vencido', 409, 'El plazo ya venció: responda sin prórroga.');
      if (cambio.hasta <= r.venceEl || cambio.hasta > prorrogaMaxima || !esDiaHabilLaboral(cambio.hasta)) {
        throw new SolicitudError('prorroga_invalida', 400, `La nueva fecha debe ser un día hábil posterior al ${r.venceEl} y hasta el ${prorrogaMaxima}.`);
      }
      set = { estado: 'en_tramite', prorrogaHasta: cambio.hasta, prorrogaMotivo: cambio.motivo };
    }
    const [nueva] = await tx
      .update(privacyRequests)
      .set({ ...set, updatedAt: ahora })
      .where(eq(privacyRequests.id, id))
      .returning();
    return vistaAdmin(nueva, hoy);
  });
}
