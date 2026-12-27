import { z } from 'zod';
import type { NotificationSubscriptionRow } from '@/lib/db/schema';
import { SUBSCRIBABLE_EVENTS, type EmailSubscription } from './subscription-events';

/** Correos vigentes por empresa, confirmados o no. */
export const MAX_SUBSCRIPTIONS = 20;

export const eventsSchema = z
  .array(z.enum(SUBSCRIBABLE_EVENTS))
  .min(1)
  .transform((events) => [...new Set(events)]);

export function toEmailSubscription(
  row: Pick<NotificationSubscriptionRow, 'id' | 'email' | 'recipientId' | 'events' | 'active'>,
): EmailSubscription {
  return { id: row.id, email: row.email ?? row.recipientId, events: row.events, confirmed: row.active };
}
