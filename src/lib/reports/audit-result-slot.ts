import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';

import { getDb } from '@/lib/db/client';
import { reports } from '@/lib/db/schema';
import { parseAuditResultRef, type AuditResultRef } from './audit-result-version';

// ---------------------------------------------------------------------------
// Reserva persistida de una generación de la Parte IV o V
// ---------------------------------------------------------------------------
// Una fila de `reports` (kind propio) por identidad de generación, con id
// DETERMINISTA (`auditGenerationSlotId`): la clave primaria hace de exclusión
// mutua, sin tabla ni índice nuevos. Guarda quién genera, hasta cuándo, y cuál
// es el último resultado completo.
//
// Por qué no `pg_advisory_lock`: DATABASE_URL apunta al pooler de Neon
// (PgBouncer en modo transacción), donde un lock de sesión no sobrevive a la
// consulta que lo tomó; y el de transacción obligaría a mantener abierta una
// transacción, y una de las 5 conexiones del pool, los minutos que tardan los
// agentes. Una fila con vencimiento se toma y se suelta en consultas cortas y
// caduca sola si la función muere.
//
// `title` lleva un token que cambia en cada escritura: todo cambio es
// "UPDATE ... WHERE title = <token leído>". Entre dos escritores Postgres
// bloquea la fila y el segundo ya no encuentra su token, así que gana uno.
// ---------------------------------------------------------------------------

export const FINANCIAL_AUDIT_SLOT_KIND = 'financial_audit_slot';

export interface AuditSlot {
  token: string;
  /** Epoch ms en que vence la reserva; null si nadie está generando. */
  leaseExpiresAt: number | null;
  /** Último resultado completo emitido para esta identidad. */
  result: AuditResultRef | null;
}

const slotWhere = (workspaceId: string, slotId: string) => [
  eq(reports.id, slotId),
  eq(reports.workspaceId, workspaceId),
  eq(reports.kind, FINANCIAL_AUDIT_SLOT_KIND),
];

export async function readAuditSlot(workspaceId: string, slotId: string): Promise<AuditSlot | null> {
  const [row] = await getDb()
    .select({ title: reports.title, data: reports.data })
    .from(reports)
    .where(and(...slotWhere(workspaceId, slotId)))
    .limit(1);
  if (!row) return null;
  const data = (row.data ?? {}) as { leaseExpiresAt?: unknown; result?: unknown };
  const result = parseAuditResultRef(data.result);
  return {
    token: row.title ?? '',
    leaseExpiresAt: typeof data.leaseExpiresAt === 'number' ? data.leaseExpiresAt : null,
    result: result.kind === 'ok' ? result.ref : null,
  };
}

/** Cambia la reserva sólo si sigue como se leyó. Devuelve el token nuevo, o null si otro se adelantó. */
async function swap(
  workspaceId: string,
  slotId: string,
  expectedToken: string,
  next: Omit<AuditSlot, 'token'>,
): Promise<string | null> {
  const token = randomUUID();
  const rows = await getDb()
    .update(reports)
    .set({ title: token, data: next })
    .where(and(...slotWhere(workspaceId, slotId), eq(reports.title, expectedToken)))
    .returning({ id: reports.id });
  return rows.length > 0 ? token : null;
}

/**
 * Toma la reserva a partir de lo leído (`current`; null si no había fila). El
 * caller ya comprobó que está libre o vencida. Devuelve el token de dueño, o
 * null si otra petición la tomó primero.
 */
export async function claimAuditSlot(args: {
  workspaceId: string;
  slotId: string;
  current: AuditSlot | null;
  leaseMs: number;
}): Promise<string | null> {
  const next = { leaseExpiresAt: Date.now() + args.leaseMs, result: args.current?.result ?? null };
  if (args.current) return swap(args.workspaceId, args.slotId, args.current.token, next);
  const token = randomUUID();
  const rows = await getDb()
    .insert(reports)
    .values({
      id: args.slotId,
      workspaceId: args.workspaceId,
      kind: FINANCIAL_AUDIT_SLOT_KIND,
      title: token,
      data: next,
    })
    .onConflictDoNothing()
    .returning({ id: reports.id });
  return rows.length > 0 ? token : null;
}

/**
 * Suelta la reserva dejando `result` como el resultado vigente. Si venció y
 * otra petición la tomó, no la toca (false).
 */
export async function releaseAuditSlot(args: {
  workspaceId: string;
  slotId: string;
  token: string;
  result: AuditResultRef | null;
}): Promise<boolean> {
  const token = await swap(args.workspaceId, args.slotId, args.token, {
    leaseExpiresAt: null,
    result: args.result,
  });
  return token !== null;
}
