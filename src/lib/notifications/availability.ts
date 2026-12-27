import 'server-only';
import { isMonthlyCloseEnabled } from '@/lib/accounting/closing/types';
import { SUBSCRIBABLE_EVENTS, type SubscribableEvent } from './subscription-events';
import { isNotificationsEnabled } from './types';

/**
 * ¿Un aviso saldría de verdad? Hace falta la bandera, el proveedor, un
 * remitente propio (el de pruebas del proveedor no entrega a terceros) y la
 * llave que firma los enlaces de confirmación y de baja.
 */
export function isEmailDeliveryReady(): boolean {
  return (
    isNotificationsEnabled() &&
    Boolean(process.env.RESEND_API_KEY) &&
    Boolean(process.env.NOTIFICATIONS_FROM) &&
    Boolean(process.env.UTOPIA_INTERNAL_SECRET)
  );
}

/** Eventos cuyo proceso emisor está encendido en este servidor. */
export function dispatchedEvents(): SubscribableEvent[] {
  const close = isMonthlyCloseEnabled();
  const active: Record<SubscribableEvent, boolean> = {
    'period.locked': close,
    'period.locked.with_warnings': close,
    'anomaly.detected': process.env.UTOPIA_ENABLE_ANOMALY_DETECTION === 'true',
  };
  return SUBSCRIBABLE_EVENTS.filter((e) => active[e]);
}
