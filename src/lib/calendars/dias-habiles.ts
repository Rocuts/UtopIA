// ---------------------------------------------------------------------------
// Plazos en días hábiles colombianos (módulo puro).
//
// Los festivos salen de `src/data/calendars/festivos.ts` (fuente única). Aquí
// sólo se cuentan días.
//
// Cómputo de los plazos de la Ley 1581 de 2012:
//   - Consultas (art. 14): 10 días hábiles; si no es posible, nueva fecha a no
//     más de 5 días hábiles del primer vencimiento.
//   - Reclamos (art. 15): 15 días hábiles desde el día siguiente al recibo;
//     nueva fecha a no más de 8 días hábiles del primer vencimiento. La
//     supresión y la revocatoria se tramitan como reclamo.
//
// Día Cívico de abril (Decreto 500 de 2024): NO se descuenta. Rige para la Rama
// Ejecutiva nacional; el responsable es un particular y no hay una regla que se
// lo extienda. Contarlo como hábil da el vencimiento más TEMPRANO: si hubiera
// duda, se responde antes, nunca tarde.
// ---------------------------------------------------------------------------

import { esDiaHabilLaboral } from '@/data/calendars/festivos';

const MS_POR_DIA = 24 * 60 * 60 * 1000;

const FORMATO_BOGOTA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Día calendario 'YYYY-MM-DD' de un instante, en hora de Colombia. */
export function fechaBogota(instante: Date): string {
  const partes = FORMATO_BOGOTA.formatToParts(instante);
  const leer = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
  return `${leer('year')}-${leer('month')}-${leer('day')}`;
}

/** ¿Es un día calendario real en formato 'YYYY-MM-DD'? */
export function esFechaIso(fecha: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const d = new Date(`${fecha}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === fecha;
}

function exigirFecha(fecha: string): void {
  if (!esFechaIso(fecha)) throw new RangeError(`Fecha inválida: ${fecha}`);
}

function mover(fecha: string, dias: number): string {
  return new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * MS_POR_DIA)
    .toISOString()
    .slice(0, 10);
}

/** N-ésimo día hábil posterior a `desde`, sin contar `desde`. */
export function sumarDiasHabiles(desde: string, dias: number): string {
  exigirFecha(desde);
  if (!Number.isInteger(dias) || dias < 1) {
    throw new RangeError(`Número de días hábiles inválido: ${dias}`);
  }
  let fecha = desde;
  for (let contados = 0; contados < dias; ) {
    fecha = mover(fecha, 1);
    if (esDiaHabilLaboral(fecha)) contados++;
  }
  return fecha;
}

/** Días hábiles entre `hoy` y `limite`: 0 si vence hoy, negativo si ya venció. */
export function restarDiasHabiles(hoy: string, limite: string): number {
  exigirFecha(hoy);
  exigirFecha(limite);
  const vencido = limite < hoy;
  const [inicio, fin] = vencido ? [limite, hoy] : [hoy, limite];
  let cuenta = 0;
  for (let f = inicio; f < fin; ) {
    f = mover(f, 1);
    if (esDiaHabilLaboral(f)) cuenta++;
  }
  // Vencido en día no hábil: aún no corre un día hábil, pero no queda ninguno.
  return vencido ? -Math.max(cuenta, 1) : cuenta;
}

export type TipoTramite = 'consulta' | 'reclamo' | 'revocatoria' | 'supresion';

export function vencimientoLey1581(
  tipo: TipoTramite,
  recibidaEl: string,
): { venceEl: string; prorrogaMaxima: string } {
  const [plazo, prorroga] = tipo === 'consulta' ? [10, 5] : [15, 8];
  const venceEl = sumarDiasHabiles(recibidaEl, plazo);
  return { venceEl, prorrogaMaxima: sumarDiasHabiles(venceEl, prorroga) };
}
