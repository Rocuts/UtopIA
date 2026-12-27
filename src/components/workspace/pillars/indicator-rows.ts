/**
 * Renglones del informe de indicadores: junta los KPI y las tarjetas de
 * `aggregatePillars` en una tabla por tema, sin repetir la misma medida, con su
 * periodo anterior, su referencia y, si es N/D, lo que falta para calcularla.
 */

import { formatCop, formatDecimal, formatPct } from '@/lib/charts/format';
import type { ExecutiveCard, PillarKpi, PillarsResult, PillarStatus } from '@/lib/pillars/types';
import type { PeriodSnapshot, PreprocessedBalance } from '@/lib/preprocessing/trial-balance';

import { INDICATOR_COPY, type IndicatorKey } from './indicator-copy';

export type Lang = 'es' | 'en';
export type TopicKey = 'liquidez' | 'rentabilidad' | 'impuestos' | 'calidad' | 'proyeccion';
export type IndicatorUnit = PillarKpi['unit'];

export interface IndicatorRow {
  key: IndicatorKey;
  label: string;
  /** Qué mide, o qué falta cuando no hay valor. */
  detail: string;
  /** Texto listo para mostrar; `null` es N/D. */
  value: string | null;
  previous: string | null;
  change: string | null;
  reference: string | null;
  status: PillarStatus | null;
}

const MINUS = '\u2212';
const NUMBER_LOCALE = { es: 'es-CO', en: 'en-US' } as const;

function withUnit(value: number, lang: Lang, es: [string, string], en: [string, string]): string {
  const rounded = Math.round(value);
  const [one, many] = lang === 'es' ? es : en;
  return `${rounded.toLocaleString(NUMBER_LOCALE[lang])} ${Math.abs(rounded) === 1 ? one : many}`;
}

export function formatIndicator(value: number, unit: IndicatorUnit, lang: Lang): string {
  const integer = Math.round(value).toLocaleString(NUMBER_LOCALE[lang]);
  switch (unit) {
    case 'cop':
      return formatCop(value, lang);
    case 'pct':
      return formatPct(value, 1, lang);
    case 'ratio':
      return formatDecimal(value, 2, lang);
    case 'score':
      return lang === 'es' ? `${integer} de 100` : `${integer} of 100`;
    case 'days':
      return withUnit(value, lang, ['día', 'días'], ['day', 'days']);
    case 'months':
      return withUnit(value, lang, ['mes', 'meses'], ['month', 'months']);
    case 'count':
      return integer;
  }
}

/** Cambio frente al periodo anterior, con signo; los porcentajes, en puntos (pp). */
export function formatChange(delta: number, unit: IndicatorUnit, lang: Lang): string {
  const size = Math.abs(delta);
  let body: string;
  if (unit === 'pct') body = `${formatDecimal(size * 100, 1, lang)} pp`;
  else body = formatIndicator(size, unit === 'score' ? 'count' : unit, lang);
  if (!/[1-9]/.test(body)) return body;
  return `${delta < 0 ? MINUS : '+'}${body}`;
}

/** El motivo que da el cálculo, sin el «N/D —» que la celda ya muestra. */
export function missingReason(description: string): string | null {
  const match = /^N\/[DA]\s*[—-]\s*([\s\S]+)$/.exec(description.trim());
  if (!match) return null;
  const text = match[1].trim();
  const sentence = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
}

interface Measure {
  value: number | null;
  unit: IndicatorUnit;
  status: PillarStatus;
  /** Cambio frente al periodo anterior, en la misma unidad. */
  delta?: number | null;
  /** Descripción del cálculo: si no hay valor, trae el motivo. */
  reason?: string;
}

function fromCard(card: ExecutiveCard | undefined, lang: Lang, unit?: IndicatorUnit): Measure | null {
  if (!card) return null;
  return {
    value: card.value,
    unit: unit ?? card.unit,
    status: card.status,
    delta: card.deltaVsComparative,
    reason: lang === 'es' ? card.descriptionEs : card.descriptionEn,
  };
}

function fromKpi(kpi: PillarKpi | undefined, lang: Lang, previous?: PillarKpi): Measure | null {
  if (!kpi) return null;
  return {
    value: kpi.value,
    unit: kpi.unit,
    status: kpi.status,
    delta: kpi.value !== null && previous && previous.value !== null ? kpi.value - previous.value : null,
    reason: lang === 'es' ? kpi.descriptionEs : kpi.descriptionEn,
  };
}

function row(key: IndicatorKey, lang: Lang, measure: Measure | null): IndicatorRow {
  const [label, detail, missing, reference] = INDICATOR_COPY[lang][key];
  if (!measure || measure.value === null) {
    return {
      key,
      label,
      detail: (measure?.reason && missingReason(measure.reason)) || missing,
      value: null,
      previous: null,
      change: null,
      reference,
      status: null,
    };
  }
  const { value, unit, status, delta } = measure;
  const compared = delta !== null && delta !== undefined;
  return {
    key,
    label,
    detail,
    value: formatIndicator(value, unit, lang),
    previous: compared ? formatIndicator(value - delta, unit, lang) : null,
    change: compared ? formatChange(delta, unit, lang) : null,
    reference,
    status,
  };
}

/** Horizonte de la proyección de caja (`HORIZON_MONTHS` en lib/pillars/futuro.ts). */
const HORIZON_MONTHS = 36;

/**
 * Duración de la caja. El cálculo dice «no se agota» de dos formas (36 en el
 * escenario base; `null` con puntaje en el conservador). Sin puntaje es N/D.
 */
function cashLife(
  key: IndicatorKey,
  lang: Lang,
  kpi: PillarKpi | undefined,
  previousKpi: PillarKpi | undefined,
): IndicatorRow {
  const lasts = kpi !== undefined && kpi.score !== null && (kpi.value === null || kpi.value >= HORIZON_MONTHS);
  const current = lasts
    ? {
        ...row(key, lang, { value: HORIZON_MONTHS, unit: 'months', status: kpi.status }),
        value: lang === 'es' ? `${HORIZON_MONTHS} meses o más` : `${HORIZON_MONTHS} months or more`,
      }
    : row(key, lang, fromKpi(kpi, lang));
  const previous = previousKpi && cashLife(key, lang, previousKpi, undefined).value;
  return { ...current, previous: current.value === null ? null : (previous ?? null) };
}

/**
 * Sin análisis de asientos, el puntaje sale de los hallazgos del balance: se
 * dice, para no presentarlo como una revisión de asientos que no se hizo.
 */
function integrity(lang: Lang, kpi: PillarKpi | undefined, previous: PillarKpi | undefined): IndicatorRow {
  const result = row('integridad', lang, fromKpi(kpi, lang, previous));
  if (result.value === null) return { ...result, detail: INDICATOR_COPY[lang].integridad[2] };
  if (!kpi?.labelEs.includes('Curator')) return result;
  return lang === 'es'
    ? {
        ...result,
        label: 'Integridad del balance',
        detail: '100 menos 20 por cada hallazgo crítico del balance. No incluye una revisión de asientos.',
      }
    : {
        ...result,
        label: 'Balance integrity',
        detail: '100 minus 20 per critical finding in the balance. It does not include a review of entries.',
      };
}

/**
 * Sin periodo anterior el flujo de efectivo toma cada saldo completo como si
 * fuera la variación del periodo: esa cifra no es un flujo y no se muestra.
 */
function hasRealCashFlow(snapshot: PeriodSnapshot): boolean {
  return snapshot.curator?.cashFlowIndirecto?.comparativePeriod !== '(sin_comparativo)';
}

export interface IndicatorInput {
  pillars: PillarsResult;
  /** Los mismos indicadores calculados sobre el periodo anterior. */
  previousPillars?: PillarsResult;
  balance?: PreprocessedBalance;
}

export function buildIndicatorTopics(
  { pillars, previousPillars, balance }: IndicatorInput,
  lang: Lang,
): Record<TopicKey, IndicatorRow[]> {
  const { escudo, valor, verdad, futuro } = pillars;
  type Area = 'escudo' | 'valor' | 'verdad' | 'futuro';
  const kpi = (area: Area, key: string, from: PillarsResult | undefined = pillars) =>
    from?.[area].kpis.find((k) => k.key === key);
  const kpiRow = (key: IndicatorKey, area: Area, kpiKey: string) =>
    row(key, lang, fromKpi(kpi(area, kpiKey), lang, kpi(area, kpiKey, previousPillars)));

  const ebitda = fromCard(valor.valorCards?.ebitda, lang);
  // Sin EBITDA el margen falta por el mismo motivo, y sólo aquél lo explica.
  const margenEbitda = fromCard(valor.valorCards?.waoo, lang);
  if (margenEbitda?.value === null) margenEbitda.reason = ebitda?.reason;

  const flujo = fromCard(valor.valorCards?.fcf, lang);
  if (flujo && balance) {
    if (!hasRealCashFlow(balance.primary)) flujo.value = null;
    if (!balance.comparative || !hasRealCashFlow(balance.comparative)) flujo.delta = null;
  }

  return {
    liquidez: [
      kpiRow('razon_corriente', 'escudo', 'solvencia_real'),
      row('prueba_acida', lang, fromCard(escudo.escudoCards?.cobertura_pasivos, lang)),
      // La tarjeta trae los días con unidad 'ratio'; el KPI es la misma medida.
      row(
        'dias_caja',
        lang,
        fromCard(escudo.escudoCards?.autonomia, lang, 'days') ?? fromKpi(kpi('escudo', 'dias_autonomia'), lang),
      ),
      row('caja_proveedores', lang, fromCard(escudo.escudoCards?.brecha_escudo, lang)),
    ],
    rentabilidad: [
      row('ebitda', lang, ebitda),
      row('margen_ebitda', lang, margenEbitda),
      kpiRow('margen_neto', 'valor', 'margen_neto_real'),
      row('costo_por_peso', lang, fromCard(valor.valorCards?.ratio, lang)),
      row('flujo_libre', lang, flujo),
      // Sin comparar: el ROE y el EVA del periodo anterior saldrían de otra base
      // (patrimonio al cierre y no promedio).
      row('roe', lang, fromKpi(kpi('valor', 'roe_dinamico'), lang)),
      row('eva', lang, fromKpi(kpi('valor', 'eva'), lang)),
    ],
    impuestos: [
      row('reserva_renta', lang, fromCard(escudo.escudoCards?.reserva_fiscal, lang)),
      row('cobertura_renta', lang, fromKpi(kpi('escudo', 'cobertura_fiscal'), lang)),
      row('renta_proyectada', lang, fromCard(futuro.futuroCards?.provision_tributaria, lang)),
    ],
    calidad: [
      row('cuadre', lang, fromCard(verdad.verdadCards?.ecuacion_maestra, lang)),
      row('consistencia', lang, fromCard(verdad.verdadCards?.consistencia, lang)),
      integrity(lang, kpi('verdad', 'score_integridad'), kpi('verdad', 'score_integridad', previousPillars)),
      row('observaciones', lang, fromCard(verdad.verdadCards?.salud_contable, lang)),
      row('variaciones', lang, fromCard(verdad.verdadCards?.anomalias, lang)),
      row('conciliacion', lang, fromKpi(kpi('verdad', 'indice_conciliacion'), lang)),
    ],
    proyeccion: [
      row('crecimiento', lang, fromCard(futuro.futuroCards?.cagr, lang)),
      cashLife('caja_base', lang, kpi('futuro', 'runway_caja'), kpi('futuro', 'runway_caja', previousPillars)),
      cashLife(
        'caja_conservadora',
        lang,
        kpi('futuro', 'punto_inflexion'),
        kpi('futuro', 'punto_inflexion', previousPillars),
      ),
      row('capacidad_inversion', lang, fromCard(futuro.futuroCards?.capacidad_inversion, lang)),
    ],
  };
}
