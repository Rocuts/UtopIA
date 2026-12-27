import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Cerradura } from '@/lib/config/modo-sin-base';

/**
 * Pase de entrada del modo sin base. Con la clave en el servidor es una fecha de
 * vencimiento firmada con ella; con sólo la huella, un valor derivado de la
 * clave. No guarda nada: cambiar la clave invalida todos los pases a la vez.
 */
export const COOKIE_PASE = 'utopia_pase';
export const DURACION_PASE_S = 30 * 24 * 60 * 60;

const firma = (vence: string, clave: string) =>
  createHmac('sha256', clave).update(`utopia-pase:v1:${vence}`).digest('base64url');

/** Compara sin revelar por el tiempo cuánto coincide. */
function iguales(a: string, b: string): boolean {
  const huella = (t: string) => createHash('sha256').update(t).digest();
  return timingSafeEqual(huella(a), huella(b));
}

/** Pase que se deduce de la clave cuando el servidor sólo conoce su huella. */
const paseDeHuella = (clave: string) =>
  createHash('sha256').update(`utopia-pase:v2:${clave}`).digest('base64url');

/** Lo que se publica: la huella del pase, de la que no salen ni el pase ni la clave. */
export const huellaDePase = (pase: string) => createHash('sha256').update(pase).digest('hex');

/** Cambia la clave recibida por un pase, o `null` si no es la correcta. */
export function abrir(recibida: string, cerradura: Cerradura, ahora = Date.now()): string | null {
  const clave = recibida.trim();
  if ('clave' in cerradura) return iguales(clave, cerradura.clave) ? firmado(clave, ahora) : null;
  const pase = paseDeHuella(clave);
  return iguales(huellaDePase(pase), cerradura.huella) ? pase : null;
}

function firmado(clave: string, ahora: number): string {
  const vence = String(Math.floor(ahora / 1000) + DURACION_PASE_S);
  return `${vence}.${firma(vence, clave)}`;
}

export function paseValido(pase: string | undefined, cerradura: Cerradura, ahora = Date.now()): boolean {
  // Sin la clave no hay con qué firmar una fecha: el plazo lo lleva la cookie.
  if ('huella' in cerradura) return Boolean(pase) && iguales(huellaDePase(pase ?? ''), cerradura.huella);
  const [vence, sello, ...resto] = (pase ?? '').split('.');
  if (!vence || !sello || resto.length > 0 || !/^\d{1,12}$/.test(vence)) return false;
  return iguales(sello, firma(vence, cerradura.clave)) && Number(vence) * 1000 > ahora;
}
