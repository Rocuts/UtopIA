/**
 * Qué año(s) de calendario corresponden a un instante. Módulo puro, sin datos:
 * lo usan servidor y cliente.
 */

import type { NationalDeadline } from './types';

const FORMATO_BOGOTA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Fecha civil `YYYY-MM-DD` en Colombia. */
export function fechaBogota(ahora: Date = new Date()): string {
  const partes = FORMATO_BOGOTA.formatToParts(ahora);
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)!.value;
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}

/** Año civil en Colombia: a las 20:00 del 31-dic sigue siendo el año que termina. */
export function anioBogota(ahora: Date = new Date()): number {
  return Number(fechaBogota(ahora).slice(0, 4));
}

/** Días hacia adelante que miran los avisos de vencimientos. */
export const HORIZONTE_DIAS = 90;

function limite(ahora: Date, horizonteDias: number): string {
  return fechaBogota(new Date(ahora.getTime() + horizonteDias * 86_400_000));
}

/** Año en curso y, si el horizonte lo alcanza, el siguiente. */
export function aniosDeVencimientos(ahora: Date = new Date(), horizonteDias = HORIZONTE_DIAS): number[] {
  const actual = anioBogota(ahora);
  return Number(limite(ahora, horizonteDias).slice(0, 4)) > actual ? [actual, actual + 1] : [actual];
}

/**
 * Une el calendario del año en curso con el del siguiente. Los dos traen los
 * vencimientos de enero siguiente (y con nombres que pueden diferir entre el
 * snapshot y el estático), así que cada uno aporta sólo lo que vence en su año.
 * Si el siguiente aún no existe, el actual se devuelve íntegro.
 *
 * Del siguiente entran los MESES que toca el horizonte, completos: cortar por
 * día dejaría a medias el rango por dígito de NIT de una misma obligación.
 */
export function unirCalendarios<T extends Pick<NationalDeadline, 'dueDate'>>(
  actual: T[],
  siguiente: T[],
  ahora: Date = new Date(),
  horizonteDias = HORIZONTE_DIAS,
): T[] {
  if (siguiente.length === 0) return actual;
  const inicioSiguiente = `${anioBogota(ahora) + 1}-01-01`;
  const mesFinal = limite(ahora, horizonteDias).slice(0, 7);
  return [
    ...actual.filter((d) => d.dueDate < inicioSiguiente || d.dueDate === 'pendiente'),
    ...siguiente.filter((d) => d.dueDate !== 'pendiente' && d.dueDate >= inicioSiguiente && d.dueDate.slice(0, 7) <= mesFinal),
  ];
}

/**
 * Vencimientos vigentes para avisos: consulta los años que hagan falta con
 * `obtener` y los une. Un fallo al leer el año siguiente no oculta el actual.
 */
export async function cargarVencimientos<T extends Pick<NationalDeadline, 'dueDate'>>(
  obtener: (anio: number) => Promise<T[]>,
  ahora: Date = new Date(),
): Promise<T[]> {
  const [actual, siguiente] = aniosDeVencimientos(ahora);
  const [filasActual, filasSiguiente] = await Promise.all([
    obtener(actual!),
    siguiente === undefined ? [] : obtener(siguiente).catch((): T[] => []),
  ]);
  return unirCalendarios(filasActual, filasSiguiente, ahora);
}
