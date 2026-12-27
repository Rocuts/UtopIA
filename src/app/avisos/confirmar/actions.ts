'use server';

import { findSubscriptionById, updateSubscriptionActive } from '@/lib/notifications/repository';
import { verifyConfirmToken } from '@/lib/notifications/unsubscribe-token';

export type ConfirmState = 'ready' | 'confirmed' | 'invalid' | 'error';

/**
 * El destinatario acepta los avisos. Pública a propósito: autoriza la firma del
 * enlace, que sólo llega a su buzón. Exige un clic porque los filtros de correo
 * abren solos los enlaces de un mensaje.
 */
export async function confirmSubscription(_prev: ConfirmState, form: FormData): Promise<ConfirmState> {
  const id = String(form.get('id') ?? '');
  const token = String(form.get('token') ?? '');
  if (!verifyConfirmToken(id, token)) return 'invalid';
  try {
    const sub = await findSubscriptionById(id);
    // Inactiva y sin eventos: la empresa la quitó o el destinatario se dio de baja.
    if (!sub || (!sub.active && sub.events.length === 0)) return 'invalid';
    if (!sub.active) await updateSubscriptionActive(id, sub.workspaceId, true);
    return 'confirmed';
  } catch (err) {
    console.error('[avisos/confirmar] error', err);
    return 'error';
  }
}
