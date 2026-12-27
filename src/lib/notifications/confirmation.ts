import 'server-only';
import { render } from '@react-email/components';
import { isEmailDeliveryReady } from './availability';
import { fromAddress } from './email/from-address';
import { getResend } from './email/resend-client';
import { ConfirmSubscriptionEmail } from './email/templates/confirm-subscription';
import * as repo from './repository';
import type { ConfirmationOutcome } from './subscription-events';
import { buildConfirmUrl } from './unsubscribe-token';

// ---------------------------------------------------------------------------
// Correo de confirmación.
//
// Es el único correo que puede recibir alguien que no lo ha pedido, así que
// lleva tres topes, contados sobre la bitácora de envíos:
//   - uno al día por suscripción (reserva atómica con la llave de idempotencia),
//   - DAILY_PER_WORKSPACE al día por empresa,
//   - MONTHLY_PER_RECIPIENT cada 30 días por destinatario, sumando empresas.
// ---------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;
export const DAILY_PER_WORKSPACE = 10;
export const MONTHLY_PER_RECIPIENT = 3;

/**
 * El nombre lo escribe la empresa y llega a un buzón ajeno: sin saltos, corto y
 * sin nada que el lector de correo convierta en enlace.
 */
export function safeCompanyName(name: string | null | undefined): string | null {
  const clean = (name ?? '')
    .replace(/[^\p{L}\p{N}\s.,&'()-]/gu, ' ')
    .replace(/\.(?=[\p{L}\p{N}]{2,})/gu, '. ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return clean || null;
}

export async function requestConfirmation(
  sub: { id: string; workspaceId: string; recipientId: string },
  companyName: string | null,
): Promise<ConfirmationOutcome> {
  const resend = isEmailDeliveryReady() ? getResend() : null;
  if (!resend) return 'unavailable';

  const now = Date.now();
  const [byWorkspace, byRecipient] = await Promise.all([
    repo.countConfirmations({ workspaceId: sub.workspaceId, since: new Date(now - DAY_MS) }),
    repo.countConfirmations({ recipientId: sub.recipientId, since: new Date(now - 30 * DAY_MS) }),
  ]);

  const reservation = {
    workspaceId: sub.workspaceId,
    subscriptionId: sub.id,
    event: repo.CONFIRMATION_EVENT,
    channel: 'email',
    recipientId: sub.recipientId,
    payload: {},
    idempotencyKey: `confirm:${sub.id}:${new Date(now).toISOString().slice(0, 10)}`,
    status: 'pending',
    attempts: 1,
  };
  if (byWorkspace >= DAILY_PER_WORKSPACE || byRecipient >= MONTHLY_PER_RECIPIENT) {
    return (await repo.checkIdempotency(sub.workspaceId, [reservation.idempotencyKey])).length > 0
      ? 'already_sent'
      : 'limited';
  }
  const log = await repo.insertLog(reservation);
  if (!log) return 'already_sent';

  try {
    const html = await render(
      ConfirmSubscriptionEmail({ companyName: safeCompanyName(companyName), confirmUrl: buildConfirmUrl(sub.id) }),
    );
    const { data, error } = await resend.emails.send({
      from: fromAddress(),
      to: sub.recipientId,
      subject: 'Confirme que quiere recibir avisos de contabilidad',
      html,
    });
    if (error) throw new Error(error.message);
    await repo.finishLog(log.id, { status: 'sent', providerMessageId: data?.id ?? null });
    return 'sent';
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[notifications/confirmation] send failed:', message);
    // Suelta la reserva: un fallo del proveedor no debe gastar el intento del día.
    await repo.finishLog(log.id, { status: 'failed', errorMessage: message, idempotencyKey: null });
    return 'failed';
  }
}
