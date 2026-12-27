import 'server-only';
import { and, count, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { notificationLog, notificationSubscriptions } from '@/lib/db/schema';
import type { NewNotificationLogRow, NotificationSubscriptionRow } from '@/lib/db/schema';
import type { NotificationChannel, NotificationEvent } from './types';

// ---------------------------------------------------------------------------
// getActiveSubscriptions
// ---------------------------------------------------------------------------

/**
 * Returns all active subscriptions for a workspace that have opted in to the
 * given event.  Supports both exact-event subscriptions and wildcard `['*']`.
 *
 * Optionally filtered by `channels` (default: all).
 */
export async function getActiveSubscriptions(
  workspaceId: string,
  event: NotificationEvent,
  channels?: NotificationChannel[],
): Promise<NotificationSubscriptionRow[]> {
  const db = getDb();

  let rows = await db
    .select()
    .from(notificationSubscriptions)
    .where(
      and(
        eq(notificationSubscriptions.workspaceId, workspaceId),
        eq(notificationSubscriptions.active, true),
      ),
    );

  // Filter by channel if requested.
  if (channels && channels.length > 0) {
    rows = rows.filter((r) => channels.includes(r.channel as NotificationChannel));
  }

  // Filter by event: subscription must include the event OR the wildcard '*'.
  rows = rows.filter((r) => {
    const events = (r.events ?? []) as string[];
    return events.includes('*') || events.includes(event);
  });

  return rows;
}

// ---------------------------------------------------------------------------
// checkIdempotency
// ---------------------------------------------------------------------------

/**
 * Returns the log rows of this workspace that already used one of `keys` and
 * were sent or skipped.  An empty array means "not seen yet".
 */
export async function checkIdempotency(workspaceId: string, keys: string[]) {
  if (keys.length === 0) return [];
  const db = getDb();
  return db
    .select()
    .from(notificationLog)
    .where(
      and(
        eq(notificationLog.workspaceId, workspaceId),
        inArray(notificationLog.idempotencyKey, keys),
        inArray(notificationLog.status, ['sent', 'skipped']),
      ),
    );
}

// ---------------------------------------------------------------------------
// insertLog
// ---------------------------------------------------------------------------

export async function insertLog(row: NewNotificationLogRow) {
  const db = getDb();
  const [inserted] = await db
    .insert(notificationLog)
    .values(row)
    .onConflictDoNothing({ target: [notificationLog.workspaceId, notificationLog.idempotencyKey] })
    .returning();
  return inserted ?? null;
}

// ---------------------------------------------------------------------------
// insertLogs — batch version used by dispatch
// ---------------------------------------------------------------------------

export async function insertLogs(rows: NewNotificationLogRow[]) {
  if (rows.length === 0) return;
  const db = getDb();
  // Sólo se repite una llave al reintentar un envío fallido: queda el último resultado.
  await db
    .insert(notificationLog)
    .values(rows)
    .onConflictDoUpdate({
      target: [notificationLog.workspaceId, notificationLog.idempotencyKey],
      set: {
        status: sql`excluded.status`,
        errorMessage: sql`excluded.error_message`,
        providerMessageId: sql`excluded.provider_message_id`,
        attempts: sql`${notificationLog.attempts} + 1`,
        sentAt: sql`excluded.sent_at`,
      },
    });
}

// ---------------------------------------------------------------------------
// Correos de confirmación (ver confirmation.ts)
// ---------------------------------------------------------------------------

export const CONFIRMATION_EVENT = 'subscription.confirmation';

/** Confirmaciones enviadas o en curso desde `since`, por empresa o por destinatario. */
export async function countConfirmations(
  filter: { since: Date } & ({ workspaceId: string } | { recipientId: string }),
): Promise<number> {
  const db = getDb();
  const [row] = await db
    .select({ n: count() })
    .from(notificationLog)
    .where(
      and(
        'workspaceId' in filter
          ? eq(notificationLog.workspaceId, filter.workspaceId)
          : eq(notificationLog.recipientId, filter.recipientId),
        eq(notificationLog.event, CONFIRMATION_EVENT),
        inArray(notificationLog.status, ['pending', 'sent']),
        gte(notificationLog.sentAt, filter.since),
      ),
    );
  return row?.n ?? 0;
}

export async function finishLog(
  id: string,
  set: Partial<Pick<NewNotificationLogRow, 'status' | 'providerMessageId' | 'errorMessage' | 'idempotencyKey'>>,
) {
  await getDb().update(notificationLog).set(set).where(eq(notificationLog.id, id));
}

// ---------------------------------------------------------------------------
// Subscription CRUD helpers (used by API routes)
// ---------------------------------------------------------------------------

// Estados de una suscripción (sin columna propia):
//   active                      → el destinatario confirmó; recibe avisos.
//   !active y con eventos       → falta que confirme; no recibe nada.
//   !active y sin eventos       → quitada por la empresa o de baja; no se lista.

/**
 * Crea la suscripción sin confirmar o cambia los eventos de la existente. Nunca
 * la activa: eso lo hace el destinatario desde el enlace de su correo.
 */
export async function createSubscription(
  workspaceId: string,
  channel: NotificationChannel,
  email: string,
  events: NotificationEvent[],
  label?: string,
) {
  const db = getDb();
  const [row] = await db
    .insert(notificationSubscriptions)
    .values({
      workspaceId,
      channel,
      recipientId: email.toLowerCase(),
      email: email.toLowerCase(),
      events,
      label: label ?? null,
      active: false,
    })
    .onConflictDoUpdate({
      target: [
        notificationSubscriptions.workspaceId,
        notificationSubscriptions.channel,
        notificationSubscriptions.recipientId,
      ],
      set: label === undefined ? { events } : { events, label },
    })
    .returning();
  return row;
}

/** Suscripciones por correo vigentes de la empresa: confirmadas o por confirmar. */
export async function listEmailSubscriptions(workspaceId: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(notificationSubscriptions)
    .where(
      and(
        eq(notificationSubscriptions.workspaceId, workspaceId),
        eq(notificationSubscriptions.channel, 'email'),
      ),
    )
    .orderBy(notificationSubscriptions.recipientId);
  return rows.filter((r) => r.active || r.events.length > 0);
}

/** Cambia los eventos de una suscripción vigente de esta empresa. */
export async function updateSubscriptionEvents(
  id: string,
  workspaceId: string,
  events: NotificationEvent[],
) {
  const db = getDb();
  const [row] = await db
    .update(notificationSubscriptions)
    .set({ events })
    .where(
      and(
        eq(notificationSubscriptions.id, id),
        eq(notificationSubscriptions.workspaceId, workspaceId),
      ),
    )
    .returning();
  return row ?? null;
}

/** Al activar guarda cuándo confirmó el destinatario; al desactivar, vacía los eventos. */
export async function updateSubscriptionActive(
  id: string,
  workspaceId: string,
  active: boolean,
) {
  const db = getDb();
  const [row] = await db
    .update(notificationSubscriptions)
    .set(active ? { active, lastSeenAt: new Date() } : { active, events: [] })
    .where(
      and(
        eq(notificationSubscriptions.id, id),
        eq(notificationSubscriptions.workspaceId, workspaceId),
      ),
    )
    .returning();
  return row ?? null;
}

export async function deleteSubscription(id: string, workspaceId: string) {
  const db = getDb();
  await db
    .delete(notificationSubscriptions)
    .where(
      and(
        eq(notificationSubscriptions.id, id),
        eq(notificationSubscriptions.workspaceId, workspaceId),
      ),
    );
}

export async function findSubscriptionById(id: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(notificationSubscriptions)
    .where(eq(notificationSubscriptions.id, id))
    .limit(1);
  return rows[0] ?? null;
}

// ---------------------------------------------------------------------------
// Recent notification log (for AlertDashboard)
// ---------------------------------------------------------------------------

export async function getRecentLog(workspaceId: string, days = 30) {
  const db = getDb();
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return db
    .select()
    .from(notificationLog)
    .where(
      and(
        eq(notificationLog.workspaceId, workspaceId),
        isNotNull(notificationLog.sentAt),
      ),
    )
    .orderBy(notificationLog.sentAt)
    .limit(200);
}
