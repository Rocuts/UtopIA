import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Pase de entrada del modo sin base: una fecha de vencimiento firmada con la
 * clave de acceso. No guarda nada en el servidor; cambiar la clave en el
 * despliegue invalida todos los pases a la vez.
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

export function claveCorrecta(recibida: string, clave: string): boolean {
  return iguales(recibida.trim(), clave);
}

export function crearPase(clave: string, ahora = Date.now()): string {
  const vence = String(Math.floor(ahora / 1000) + DURACION_PASE_S);
  return `${vence}.${firma(vence, clave)}`;
}

export function paseValido(pase: string | undefined, clave: string, ahora = Date.now()): boolean {
  const [vence, sello, ...resto] = (pase ?? '').split('.');
  if (!vence || !sello || resto.length > 0 || !/^\d{1,12}$/.test(vence)) return false;
  return iguales(sello, firma(vence, clave)) && Number(vence) * 1000 > ahora;
}
