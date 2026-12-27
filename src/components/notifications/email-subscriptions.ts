/** Avisos por correo en el navegador: llamadas a la API y códigos de error. */

import {
  SUBSCRIBABLE_EVENTS,
  type ConfirmationOutcome,
  type EmailSubscription,
  type EmailSubscriptionList,
  type SubscribableEvent,
} from '@/lib/notifications/subscription-events';

const PATH = '/api/notifications/subscriptions';
const CODES = ['limit_reached', 'not_found', 'offline'] as const;
export type SubscriptionErrorCode = (typeof CODES)[number] | 'email' | 'events' | 'duplicate' | 'unknown';

export class SubscriptionError extends Error {
  constructor(public readonly code: SubscriptionErrorCode) {
    super(code);
  }
}

export const errorCode = (err: unknown): SubscriptionErrorCode =>
  err instanceof SubscriptionError ? err.code : 'unknown';

async function send<T>(url: string, method: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new SubscriptionError('offline');
  }
  const json = (await res.json().catch(() => ({}))) as { error?: unknown };
  if (!res.ok) throw new SubscriptionError(CODES.find((c) => c === json.error) ?? 'unknown');
  return json as T;
}

export async function listSubscriptions(signal: AbortSignal): Promise<EmailSubscriptionList> {
  const res = await fetch(PATH, { signal });
  if (!res.ok) throw new SubscriptionError('unknown');
  return (await res.json()) as EmailSubscriptionList;
}

/** Agrega el correo, o vuelve a pedirle la confirmación si ya estaba sin confirmar. */
export const requestSubscription = (email: string, events: string[]) =>
  send<{ confirmation: ConfirmationOutcome }>(PATH, 'POST', { channel: 'email', email, events });

export const changeEvents = (id: string, events: string[]) => send(`${PATH}/${id}`, 'PATCH', { events });

export const removeSubscription = (id: string) => send(`${PATH}/${id}`, 'DELETE');

/** Los avisos conocidos que recibe; `'*'` (suscripción antigua) los incluye todos. */
export const receivedEvents = (sub: Pick<EmailSubscription, 'events'>): SubscribableEvent[] =>
  SUBSCRIBABLE_EVENTS.filter((e) => sub.events.includes('*') || sub.events.includes(e));

/** Opciones del formulario: lo que hoy se despacha y lo que esa persona ya tenía. */
export function eventOptions(
  offered: SubscribableEvent[],
  sub: EmailSubscription | null,
): Array<{ event: SubscribableEvent; sentNow: boolean }> {
  const current = sub ? receivedEvents(sub) : [];
  return SUBSCRIBABLE_EVENTS.filter((e) => offered.includes(e) || current.includes(e)).map((event) => ({
    event,
    sentNow: offered.includes(event),
  }));
}

export function formIssue(
  email: string,
  events: string[],
  existing: EmailSubscription[],
): SubscriptionErrorCode | null {
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return 'email';
  if (existing.some((s) => s.email === clean)) return 'duplicate';
  return events.length === 0 ? 'events' : null;
}
