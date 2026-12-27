/**
 * Eventos a los que una persona se puede suscribir: sólo los que algún proceso
 * despacha. `reconciliation.broken` y `health_check.failed` tienen plantilla,
 * pero ningún emisor; agréguelos aquí cuando lo tengan.
 */
import type { NotificationEvent } from './types';

export const SUBSCRIBABLE_EVENTS = [
  'period.locked', // cierre automático mensual y cierre anual
  'period.locked.with_warnings', // el mismo cierre, aprobado con salvedades
  'anomaly.detected', // revisión nocturna de asientos
] as const satisfies readonly NotificationEvent[];

export type SubscribableEvent = (typeof SUBSCRIBABLE_EVENTS)[number];

/** Suscripción tal como la entrega la API. */
export interface EmailSubscription {
  id: string;
  email: string;
  /** `'*'` = todos (suscripciones antiguas). */
  events: string[];
  /** El destinatario aceptó recibir los avisos. Sin eso no se le envía ninguno. */
  confirmed: boolean;
}

export interface EmailSubscriptionList {
  items: EmailSubscription[];
  /** El servidor puede enviar correo. */
  delivery: boolean;
  /** Eventos cuyo proceso está activo en este servidor. */
  events: SubscribableEvent[];
}

/** Qué pasó con el correo de confirmación al agregar o reenviar. */
export type ConfirmationOutcome =
  | 'not_needed' // ya estaba confirmado
  | 'sent'
  | 'already_sent' // ya salió hoy para este correo
  | 'limited' // tope de confirmaciones
  | 'unavailable' // el servidor no puede enviar correo
  | 'failed';
