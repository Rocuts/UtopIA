'use client';

/**
 * PnLWaterfall — puente de ingresos a utilidad neta, en barras horizontales:
 * los nombres de los renglones se leen completos también en el celular.
 *
 * «Otros ingresos (42)» sólo aparece cuando el puente trae `otrosIngresos`
 * (ingresos operacionales separados de los no operacionales, IW4). «No
 * operacionales (53)» agrupa el grupo 53 y cualquier otro grupo de la clase 5
 * distinto de 51, 52 y 54.
 */

import { useMemo } from 'react';
import ReactECharts from 'echarts-for-react/lib/core';

import { echarts } from '@/lib/charts/setup';
import { formatBigCop, formatCop } from '@/lib/charts/format';
import { ChartContainer } from './ChartContainer';
import { CHART_IMAGE } from './chart-image';
import { axisLabel, baseOption, tooltipHtml, tooltipStyle, useChartInk } from './chart-style';

export interface PnLWaterfallData {
  /** Ingresos operacionales netos (41 − 4175) cuando viene `otrosIngresos`. */
  ingresos: number;
  /** Ingresos no operacionales (grupo 42 y demás de la clase 4 ≠ 41). */
  otrosIngresos?: number;
  costos: number;
  gastosOperacionales: number;
  /** No operacionales: grupo 53 y otros grupos de la clase 5 ≠ 51/52/54. */
  gastosFinancieros: number;
  impuestos: number;
  /** Si `null`, se calcula como ingresos - sumas. */
  utilidadNeta?: number;
}

export interface PnLWaterfallProps {
  data: PnLWaterfallData;
  language?: 'es' | 'en';
  height?: number;
}

export interface BarStep {
  label: string;
  /** Tamaño del segmento visible; los totales conservan su signo. */
  value: number;
  /** Punto donde empieza el segmento (acumulado anterior). */
  offset: number;
  kind: 'anchor' | 'positive' | 'negative';
}

const LABELS = {
  es: {
    ingresos: 'Ingresos',
    costos: 'Costos',
    gastos: 'Gastos de operación',
    otros: 'Otros ingresos (42)',
    noOperacionales: 'No operacionales (53)',
    impuestos: 'Impuestos',
    utilidad: 'Utilidad neta',
  },
  en: {
    ingresos: 'Revenue',
    costos: 'Costs',
    gastos: 'Operating expenses',
    otros: 'Other income (42)',
    noOperacionales: 'Non-operating (53)',
    impuestos: 'Taxes',
    utilidad: 'Net income',
  },
} as const;

export function buildPnlWaterfallSteps(data: PnLWaterfallData, language: 'es' | 'en' = 'es'): BarStep[] {
  const t = LABELS[language];
  const ut =
    data.utilidadNeta ??
    data.ingresos +
      (data.otrosIngresos ?? 0) -
      data.costos -
      data.gastosOperacionales -
      data.gastosFinancieros -
      data.impuestos;
  const steps: BarStep[] = [{ label: t.ingresos, value: data.ingresos, offset: 0, kind: 'anchor' }];

  let running = data.ingresos;
  // Montos POSITIVOS son reducciones; los otros ingresos se restan con signo
  // invertido para que sumen al acumulado.
  const reductions: Array<[string, number]> = [
    [t.costos, data.costos],
    [t.gastos, data.gastosOperacionales],
    ...(data.otrosIngresos !== undefined
      ? ([[t.otros, -data.otrosIngresos]] as Array<[string, number]>)
      : []),
    [t.noOperacionales, data.gastosFinancieros],
    [t.impuestos, data.impuestos],
  ];
  for (const [label, val] of reductions) {
    const reduces = val >= 0;
    const size = Math.abs(val);
    steps.push({
      label,
      value: size,
      offset: reduces ? running - size : running,
      kind: reduces ? 'negative' : 'positive',
    });
    running -= val;
  }
  steps.push({ label: t.utilidad, value: ut, offset: 0, kind: 'anchor' });
  return steps;
}

/** Monto con su efecto sobre la utilidad: lo que resta va negativo. */
export function signedStep(step: BarStep): number {
  return step.kind === 'negative' ? -step.value : step.value;
}

export function PnLWaterfall({ data, language = 'es', height = 320 }: PnLWaterfallProps) {
  const ink = useChartInk();
  const es = language === 'es';
  const empty =
    !Number.isFinite(data.ingresos) ||
    (data.ingresos === 0 && !(data.otrosIngresos !== undefined && data.otrosIngresos !== 0));

  const option = useMemo(() => {
    const steps = buildPnlWaterfallSteps(data, language);
    const kinds = [
      { kind: 'anchor', name: es ? 'Total' : 'Total', color: ink.text },
      { kind: 'negative', name: es ? 'Resta' : 'Subtracts', color: ink.gold },
      { kind: 'positive', name: es ? 'Suma' : 'Adds', color: ink.teal },
    ].filter((k) => steps.some((s) => s.kind === k.kind));

    return {
      ...baseOption(ink),
      tooltip: {
        ...tooltipStyle(ink),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const first = (Array.isArray(params) ? params : [params])[0] as { dataIndex: number } | undefined;
          const step = first && steps[first.dataIndex];
          if (!step) return '';
          return tooltipHtml(step.label, [
            { name: es ? 'Valor' : 'Amount', value: formatCop(signedStep(step), language) },
          ]);
        },
      },
      legend: {
        top: 0,
        left: 0,
        itemWidth: 10,
        itemHeight: 10,
        itemGap: 20,
        selectedMode: false,
        data: kinds.map((k) => k.name),
        textStyle: { color: ink.muted, fontSize: 13, fontFamily: ink.font },
      },
      grid: { top: 36, right: 72, bottom: 0, left: 0, containLabel: true },
      xAxis: {
        type: 'value',
        splitNumber: 4,
        axisLabel: {
          ...axisLabel(ink),
          hideOverlap: true,
          formatter: (v: number) => formatBigCop(v, language),
        },
        splitLine: { lineStyle: { color: ink.grid, type: 'solid' } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: steps.map((s) => s.label),
        axisLabel: { ...axisLabel(ink), color: ink.text, fontSize: 13 },
        axisLine: { lineStyle: { color: ink.muted } },
        axisTick: { show: false },
      },
      series: [
        // Tramo invisible hasta el acumulado. `stackStrategy: 'all'`: el puente
        // debe seguir en su sitio cuando el acumulado queda bajo cero (pérdida).
        {
          name: 'offset',
          type: 'bar',
          stack: 'puente',
          stackStrategy: 'all',
          silent: true,
          itemStyle: { color: 'transparent' },
          data: steps.map((s) => s.offset),
        },
        ...kinds.map(({ kind, name, color }) => ({
          name,
          type: 'bar',
          stack: 'puente',
          stackStrategy: 'all',
          barWidth: 20,
          itemStyle: { color, borderRadius: 2 },
          emphasis: { disabled: true },
          data: steps.map((s) => (s.kind === kind ? s.value : 0)),
          label: {
            show: true,
            position: 'right',
            color: ink.text,
            fontSize: 12,
            fontFamily: ink.font,
            formatter: (p: { dataIndex: number }) => {
              const step = steps[p.dataIndex];
              return step.kind === kind ? formatBigCop(signedStep(step), language) : '';
            },
          },
        })),
      ],
    };
  }, [data, es, ink, language]);

  return (
    <ChartContainer
      height={height}
      empty={empty}
      emptyLabel={es ? 'No hay ingresos registrados en el periodo.' : 'No revenue recorded in the period.'}
    >
      <ReactECharts
        echarts={echarts}
        option={option}
        style={{ height: '100%', width: '100%' }}
        notMerge
        opts={{ renderer: 'canvas' }}
        {...CHART_IMAGE}
        aria-label={
          es
            ? 'Barras de ingresos a utilidad neta; los valores están en la tabla'
            : 'Bars from revenue to net income; the figures are in the table'
        }
        data-testid="chart-waterfall"
      />
    </ChartContainer>
  );
}

export default PnLWaterfall;
