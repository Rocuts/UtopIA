'use client';

/**
 * RunwayProjection — caja proyectada a 36 meses en tres escenarios, con la
 * línea de caja en cero.
 *
 * valoracion-24: conservador y agresivo son SUPUESTOS DE SENSIBILIDAD sobre
 * los ingresos, no pronósticos. Nombres y rótulos salen de RUNWAY_ESCENARIOS
 * (src/lib/kpis/runway.ts), la misma fuente que calcula la serie.
 */

import { useMemo } from 'react';
import ReactECharts from 'echarts-for-react/lib/core';

import { echarts } from '@/lib/charts/setup';
import { formatBigCop, formatCop } from '@/lib/charts/format';
import { RUNWAY_ESCENARIOS, RUNWAY_SERIE_BASE } from '@/lib/kpis/runway';
import { ChartContainer } from './ChartContainer';
import { CHART_IMAGE } from './chart-image';
import {
  axisLabel,
  baseOption,
  legendStyle,
  referenceLine,
  tooltipHtml,
  tooltipStyle,
  useChartInk,
} from './chart-style';

export interface RunwayMonth {
  month: string; // 'YYYY-MM' o 'M+1', 'M+2', etc.
  base: number;
  conservador: number;
  agresivo: number;
}

export interface RunwayProjectionProps {
  months: RunwayMonth[];
  height?: number;
  language?: 'es' | 'en';
}

/**
 * Textos del gráfico por idioma. `scenarios` explica cada escenario con el
 * rótulo de su cálculo (I5-niif 7).
 */
export function runwayProjectionTexts(language: 'es' | 'en') {
  const { conservador, agresivo } = RUNWAY_ESCENARIOS;
  const base = RUNWAY_SERIE_BASE;
  if (language === 'en') {
    return {
      title: 'Projected cash over 36 months',
      scenarios: [
        { name: base.nombreEn, label: base.rotuloEn },
        { name: conservador.nombreEn, label: conservador.rotuloEn },
        { name: agresivo.nombreEn, label: agresivo.rotuloEn },
      ],
      series: { base: base.nombreEn, conservador: conservador.nombreEn, agresivo: agresivo.nombreEn },
      cashZero: 'Cash at zero',
      empty: 'There is no projection: the period does not say how many months it covers.',
      ariaLabel: 'Projected cash over 36 months in three scenarios; the figures are in the table',
    };
  }
  return {
    title: 'Caja proyectada a 36 meses',
    scenarios: [
      { name: base.nombre, label: base.rotulo },
      { name: conservador.nombre, label: conservador.rotulo },
      { name: agresivo.nombre, label: agresivo.rotulo },
    ],
    series: { base: base.nombre, conservador: conservador.nombre, agresivo: agresivo.nombre },
    cashZero: 'Caja en cero',
    empty: 'No hay proyección: el periodo no dice cuántos meses cubre.',
    ariaLabel: 'Caja proyectada a 36 meses en tres escenarios; los valores están en la tabla',
  };
}

export function RunwayProjection({ months, height = 340, language = 'es' }: RunwayProjectionProps) {
  const ink = useChartInk();
  const empty = !months || months.length === 0;
  const texts = useMemo(() => runwayProjectionTexts(language), [language]);

  const option = useMemo(() => {
    if (empty) return {};
    const series = [
      { key: 'base', name: texts.series.base, color: ink.text, width: 2.5 },
      { key: 'conservador', name: texts.series.conservador, color: ink.gold, width: 2 },
      { key: 'agresivo', name: texts.series.agresivo, color: ink.teal, width: 2 },
    ] as const;

    return {
      ...baseOption(ink),
      tooltip: {
        ...tooltipStyle(ink),
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: ink.muted, width: 1, type: 'solid' } },
        formatter: (params: unknown) => {
          const first = (Array.isArray(params) ? params : [params])[0] as { dataIndex: number } | undefined;
          const m = first && months[first.dataIndex];
          if (!m) return '';
          return tooltipHtml(
            m.month,
            series.map((s) => ({ name: s.name, value: formatCop(m[s.key], language), color: s.color })),
          );
        },
      },
      legend: { ...legendStyle(ink), data: series.map((s) => s.name) },
      grid: { top: 40, right: 24, bottom: 0, left: 0, containLabel: true },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: months.map((m) => m.month),
        axisLabel: { ...axisLabel(ink), hideOverlap: true },
        axisLine: { onZero: false, lineStyle: { color: ink.muted } },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        splitNumber: 5,
        axisLabel: { ...axisLabel(ink), formatter: (v: number) => formatBigCop(v, language) },
        splitLine: { lineStyle: { color: ink.grid, type: 'solid' } },
      },
      series: series.map((s) => ({
        name: s.name,
        type: 'line',
        symbol: 'circle',
        symbolSize: 8,
        showSymbol: false,
        lineStyle: { width: s.width, color: s.color, join: 'round', cap: 'round' },
        itemStyle: { color: s.color, borderColor: ink.surface, borderWidth: 2 },
        emphasis: { disabled: true },
        data: months.map((m) => m[s.key]),
        z: s.key === 'base' ? 4 : 3,
        ...(s.key === 'base'
          ? { markLine: { ...referenceLine(ink, texts.cashZero), data: [{ yAxis: 0 }] } }
          : {}),
      })),
    };
  }, [months, empty, ink, texts, language]);

  return (
    <ChartContainer title={texts.title} height={height} empty={empty} emptyLabel={texts.empty}>
      <ReactECharts
        echarts={echarts}
        option={option}
        style={{ height: '100%', width: '100%' }}
        notMerge
        opts={{ renderer: 'canvas' }}
        {...CHART_IMAGE}
        aria-label={texts.ariaLabel}
        data-testid="chart-runway"
      />
    </ChartContainer>
  );
}

export default RunwayProjection;
