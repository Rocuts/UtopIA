/**
 * Reglas que convierten los dígitos del NIT (sin DV) en un plazo. Módulo puro.
 */

/**
 * Convierte el dígito de NIT al día hábil del mes según convención DIAN.
 *
 * Decreto 2229/2023 (compilado en el DUR 1625/2016), arts. 1.6.1.13.2.12 y
 * 1.6.1.13.2.33: dígito 1 = 7º hábil, dígito 2 = 8º, …, dígito 9 = 15º,
 * dígito 0 = 16º (último). Vence en orden ascendente.
 * https://normograma.dian.gov.co/dian/compilacion/docs/decreto_2229_2023.htm
 *
 * FUENTE ÚNICA. `src/data/calendars/nacional-2026.ts` tenía su propia copia de
 * esta regla, invertida, y de ahí salían todos los vencimientos del calendario
 * nacional. Cualquier consumidor nuevo importa esta función; no la reimplementa.
 */
export function digitToBusinessDay(digit: number): number {
  if (!Number.isInteger(digit) || digit < 0 || digit > 9) {
    throw new Error(`Dígito NIT inválido: ${digit}`);
  }
  return digit === 0 ? 16 : digit + 6;
}

/**
 * Comprime una tabla indexada por los DOS últimos dígitos del NIT al shape
 * `nitDigit: 0–9` de `NationalDeadline`, devolviendo la fecha MÁS TEMPRANA
 * compatible con ese último dígito.
 *
 * Un solo dígito no determina el plazo, así que hay que elegir un
 * representante. La elección no es simétrica: publicar una fecha ANTERIOR a la
 * legal sólo adelanta la presentación; publicar una POSTERIOR produce
 * extemporaneidad (Art. 641 / Art. 651 E.T.). Por eso siempre el mínimo.
 */
export function fechaMasTempranaPorUltimoDigito(
  ultimoDigito: number,
  lookup: (dosDigitos: number) => string,
): string {
  if (!Number.isInteger(ultimoDigito) || ultimoDigito < 0 || ultimoDigito > 9) {
    throw new Error(`Último dígito inválido: ${ultimoDigito}`);
  }
  const fechas = Array.from({ length: 10 }, (_, decena) => lookup(decena * 10 + ultimoDigito));
  return fechas.slice().sort()[0]!;
}
