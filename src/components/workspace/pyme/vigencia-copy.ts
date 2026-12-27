/**
 * Textos es/en de las pantallas Pyme que dependen del año gravable.
 */
import type { AvisoVigencia } from '@/lib/normativa/reformas/ley-2646-2026';

export type Idioma = 'es' | 'en';

/** Último año gravable con reglas tabuladas que se puede consultar rotulado. */
export const ANIO_REFERENCIA = 2026;

export const VIGENCIA_COPY = {
  es: {
    ndTitulo: 'Comparación N/D para {anio}',
    ndCuerpo: 'No calculamos {anio} con las reglas del año anterior.',
    verReferencia: 'Ver con las reglas de {anio}',
    volver: 'Volver a {anio}',
    rotulo: 'Reglas del año gravable {anio}. No sirven para decidir el régimen de {actual}.',
    noGuardar: 'Las comparaciones de otro año no se guardan en el historial.',
    ivaNdTitulo: 'Umbral de IVA {anio}: N/D',
    ivaNdCuerpo:
      'Falta la UVT oficial de {anio}, así que todavía no podemos decirle en pesos desde dónde le toca cobrar IVA. El umbral legal son 3.500 UVT de ingresos.',
  },
  en: {
    ndTitulo: 'Comparison N/A for {anio}',
    ndCuerpo: 'We do not compute {anio} with the previous year\'s rules.',
    verReferencia: 'View with the {anio} rules',
    volver: 'Back to {anio}',
    rotulo: 'Tax year {anio} rules. Do not use them to choose the regime for {actual}.',
    noGuardar: 'Comparisons for another year are not saved to the history.',
    ivaNdTitulo: 'VAT threshold {anio}: N/A',
    ivaNdCuerpo:
      'The official {anio} UVT is missing, so we cannot yet tell you in pesos when you must start charging VAT. The legal threshold is 3,500 UVT of income.',
  },
} as const;

export function conAnio(texto: string, anio: number, actual: number = anio): string {
  return texto.replaceAll('{anio}', String(anio)).replaceAll('{actual}', String(actual));
}

/** Motivos del N/D en el idioma de la pantalla. */
export function motivosND(
  r: { motivo: string | null; avisos: readonly AvisoVigencia[] },
  idioma: Idioma,
): string[] {
  if (r.avisos.length > 0) return r.avisos.map((a) => (idioma === 'en' ? a.mensajeEn : a.mensaje));
  return r.motivo ? [r.motivo] : [];
}
