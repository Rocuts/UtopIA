/**
 * Enlaces firmados (HMAC-SHA256) de los correos de avisos: se usan sin iniciar
 * sesión.
 *
 *   baja         → base64url(HMAC(subscriptionId)); no vence.
 *   confirmación → `<vence>.<base64url(HMAC("confirm:" + id + ":" + vence))>`.
 *
 * El prefijo separa los dos usos: un enlace de baja no sirve para confirmar.
 */
import { createHmac, timingSafeEqual } from 'crypto';
import { publicBaseUrl } from './public-url';

const CONFIRM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function secret(): string {
  const s = process.env.UTOPIA_INTERNAL_SECRET;
  if (!s) throw new Error('UTOPIA_INTERNAL_SECRET is not set');
  return s;
}

function sign(message: string): string {
  return createHmac('sha256', secret()).update(message).digest('base64url');
}

function matches(message: string, token: string): boolean {
  try {
    const a = Buffer.from(sign(message));
    const b = Buffer.from(token);
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function buildUnsubscribeToken(subscriptionId: string): string {
  return sign(subscriptionId);
}

export function verifyUnsubscribeToken(subscriptionId: string, token: string): boolean {
  return matches(subscriptionId, token);
}

export function buildUnsubscribeUrl(subscriptionId: string, baseUrl = publicBaseUrl()): string {
  const query = new URLSearchParams({ token: buildUnsubscribeToken(subscriptionId), id: subscriptionId });
  return `${baseUrl}/api/notifications/unsubscribe?${query}`;
}

export function buildConfirmToken(subscriptionId: string, now = Date.now()): string {
  const expires = now + CONFIRM_TTL_MS;
  return `${expires}.${sign(`confirm:${subscriptionId}:${expires}`)}`;
}

export function verifyConfirmToken(subscriptionId: string, token: string, now = Date.now()): boolean {
  const [expires, mac, ...rest] = token.split('.');
  if (!mac || rest.length > 0 || !/^\d{1,15}$/.test(expires) || Number(expires) < now) return false;
  return matches(`confirm:${subscriptionId}:${expires}`, mac);
}

export function buildConfirmUrl(subscriptionId: string): string {
  const query = new URLSearchParams({ id: subscriptionId, token: buildConfirmToken(subscriptionId) });
  return `${publicBaseUrl()}/avisos/confirmar?${query}`;
}
