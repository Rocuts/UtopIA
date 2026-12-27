/** Lectura y escritura de pesos en un campo de texto, según el idioma. */
import { formatDecimal, type FormatLanguage } from '@/lib/charts/format';
import { parseCOPStrict } from '@/lib/format/cop';

export function moneyToText(value: number | null, language: FormatLanguage): string {
  if (value === null) return '';
  return formatDecimal(value, Number.isInteger(value) ? 0 : 2, language);
}

/** Pesos escritos por la persona; `null` si está vacío o no es una cifra. */
export function textToMoney(text: string, language: FormatLanguage): number | null {
  if (text.trim() === '') return null;
  // `parseCOPStrict` lee formato colombiano; en inglés los separadores van al
  // revés. Primero manda el idioma y luego, si no hay duda posible, el otro formato.
  const swapped = text.replace(/[.,]/g, (c) => (c === '.' ? ',' : '.'));
  const [own, other] = language === 'en' ? [swapped, text] : [text, swapped];
  // Mientras se edita, los miles quedan descuadrados («1.200.00»): cuentan los dígitos.
  const parsed = parseCOPStrict(own) ?? parseCOPStrict(other) ?? parseCOPStrict(own.replace(/\./g, ''));
  return parsed === null ? null : Number(parsed);
}
