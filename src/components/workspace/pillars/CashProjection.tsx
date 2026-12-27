'use client';

/**
 * CashProjection — caja a 12 meses con el crecimiento y las salidas que fije
 * el usuario. Recalcula con `buildFuturoBarSeries`.
 *
 * Indexación de gastos fijos (ratios-kpis-29): la proyección usa el supuesto
 * de escenario de `describeIpcAssumption()` (4,5 % anual, sin fuente oficial)
 * y la vista lo rotula.
 */

import { useId, useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react/lib/core';

import { ChartContainer } from '@/components/charts/ChartContainer';
import { CHART_IMAGE } from '@/components/charts/chart-image';
import {
  axisLabel,
  baseOption,
  legendStyle,
  referenceLine,
  tooltipHtml,
  tooltipStyle,
  useChartInk,
} from '@/components/charts/chart-style';
import { useCapexEvents } from '@/hooks/useCapexEvents';
import { formatBigCop, formatCop } from '@/lib/charts/format';
import { echarts } from '@/lib/charts/setup';
import {
  buildFuturoBarSeries,
  describeIpcAssumption,
  type FuturoBarSeries,
} from '@/lib/pillars/futuro-bars';
import type { PreprocessedBalance } from '@/lib/preprocessing/trial-balance';

import { CashEvents, FIELD } from './CashEvents';

export interface CashProjectionProps {
  series: FuturoBarSeries[];
  language: 'es' | 'en';
  /** Con el balance se puede cambiar el crecimiento y restar salidas previstas. */
  balance?: PreprocessedBalance;
  /** Separa por empresa las salidas guardadas en el navegador. */
  workspaceId?: string;
}

const MAX_GROWTH = 50;

const TEXT = {
  es: {
    title: 'Caja proyectada a 12 meses',
    base: 'Base',
    cons: 'Conservador',
    agr: 'Agresivo',
    zero: 'Caja en cero',
    month: 'Mes',
    outflows: 'Salidas previstas',
    growth: 'Crecimiento de ingresos del escenario base, en %',
    growthHelp: 'Entre −50 y 50. No cambia los otros dos escenarios.',
    factors: [
      ['Base', 'ingresos del periodo con el crecimiento que usted fije.'],
      ['Conservador', 'ingresos 0,85× y gastos variables 1,05×.'],
      ['Agresivo', 'ingresos 1,10× y gastos variables 0,98×.'],
    ],
    crosses: (m: number) => `En el escenario conservador la caja se agota en el mes ${m}.`,
    empty: 'No hay proyección: el periodo no dice cuántos meses cubre.',
    details: 'Ver la tabla mes a mes',
    aria: 'Caja proyectada a 12 meses en tres escenarios; los valores están en la tabla mes a mes',
  },
  en: {
    title: 'Projected cash over 12 months',
    base: 'Base',
    cons: 'Conservative',
    agr: 'Aggressive',
    zero: 'Cash at zero',
    month: 'Month',
    outflows: 'Planned outflows',
    growth: 'Revenue growth in the base scenario, in %',
    growthHelp: 'Between −50 and 50. It does not change the other two scenarios.',
    factors: [
      ['Base', 'period revenue with the growth you set.'],
      ['Conservative', 'revenue 0.85× and variable expenses 1.05×.'],
      ['Aggressive', 'revenue 1.10× and variable expenses 0.98×.'],
    ],
    crosses: (m: number) => `In the conservative scenario cash runs out in month ${m}.`,
    empty: 'There is no projection: the period does not say how many months it covers.',
    details: 'See the month-by-month table',
    aria: 'Projected cash over 12 months in three scenarios; the figures are in the month-by-month table',
  },
} as const;

export function CashProjection({ series, language, balance, workspaceId = 'default' }: CashProjectionProps) {
  const ink = useChartInk();
  const t = TEXT[language];
  const growthId = useId();
  const [growthText, setGrowthText] = useState('0');
  const { events, addEvent, removeEvent } = useCapexEvents(workspaceId);

  const parsed = parseInt(growthText, 10);
  const growth = Number.isNaN(parsed) ? 0 : Math.min(MAX_GROWTH, Math.max(-MAX_GROWTH, parsed)) / 100;

  const points = useMemo(
    () => (balance ? buildFuturoBarSeries(balance, { growthOverride: growth, capexEvents: events }) : series),
    [balance, series, growth, events],
  );
  const firstBreak = points.find((p) => p.cajaConservadora <= 0);
  const hasOutflows = points.some((p) => p.capexAplicado > 0);

  const option = useMemo(() => {
    const lines = [
      { key: 'cajaBase', name: t.base, color: ink.text, width: 2.5 },
      { key: 'cajaConservadora', name: t.cons, color: ink.gold, width: 2 },
      { key: 'cajaAgresiva', name: t.agr, color: ink.teal, width: 2 },
    ] as const;
    const namesOf = (month: number) => events.filter((e) => e.monthOffset === month).map((e) => e.name);

    return {
      ...baseOption(ink),
      tooltip: {
        ...tooltipStyle(ink),
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: ink.muted, width: 1, type: 'solid' } },
        formatter: (params: unknown) => {
          const first = (Array.isArray(params) ? params : [params])[0] as { dataIndex: number } | undefined;
          const point = first && points[first.dataIndex];
          if (!point) return '';
          return tooltipHtml(`${t.month} ${point.monthIndex}`, [
            ...lines.map((l) => ({
              name: l.name,
              value: formatBigCop(point[l.key], language),
              color: l.color,
            })),
            ...(point.capexAplicado > 0
              ? [
                  {
                    name: namesOf(point.monthIndex).join(', ') || t.outflows,
                    value: formatBigCop(-point.capexAplicado, language),
                  },
                ]
              : []),
          ]);
        },
      },
      legend: { ...legendStyle(ink), data: lines.map((l) => l.name) },
      grid: { top: 40, right: 24, bottom: 0, left: 0, containLabel: true },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: points.map((p) => `${t.month} ${p.monthIndex}`),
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
      series: lines.map((l) => ({
        name: l.name,
        type: 'line',
        // Los meses con una salida prevista quedan marcados en la línea base.
        symbol: 'circle',
        symbolSize: 9,
        showSymbol: l.key === 'cajaBase',
        lineStyle: { width: l.width, color: l.color, join: 'round', cap: 'round' },
        itemStyle: { color: l.color, borderColor: ink.surface, borderWidth: 2 },
        emphasis: { disabled: true },
        z: l.key === 'cajaBase' ? 4 : 3,
        data: points.map((p) => ({
          value: Math.round(p[l.key]),
          ...(l.key === 'cajaBase' && p.capexAplicado === 0 ? { symbol: 'none' } : {}),
        })),
        ...(l.key === 'cajaBase'
          ? { markLine: { ...referenceLine(ink, t.zero), data: [{ yAxis: 0 }] } }
          : {}),
      })),
    };
  }, [points, events, ink, language, t]);

  const ipc = describeIpcAssumption();

  return (
    <div className="flex flex-col gap-6">
      <ChartContainer title={t.title} height={340} empty={points.length === 0} emptyLabel={t.empty}>
        <ReactECharts
          echarts={echarts}
          option={option}
          style={{ height: '100%', width: '100%' }}
          notMerge
          opts={{ renderer: 'canvas' }}
          {...CHART_IMAGE}
          aria-label={t.aria}
          data-testid="chart-futuro-trend"
        />
      </ChartContainer>

      {firstBreak && <p className="text-sm font-semibold text-danger">{t.crosses(firstBreak.monthIndex)}</p>}

      {points.length > 0 && (
        <details>
          <summary className="w-fit cursor-pointer rounded-xs text-sm font-medium text-n-1000 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500">
            {t.details}
          </summary>
          <div className="mt-3 overflow-x-auto" data-lenis-prevent>
            <table className="tabla min-w-[34rem]">
              <thead>
                <tr>
                  <th scope="col">{t.month}</th>
                  <th scope="col" className="cifra">{t.base}</th>
                  <th scope="col" className="cifra">{t.cons}</th>
                  <th scope="col" className="cifra">{t.agr}</th>
                  {hasOutflows && <th scope="col" className="cifra">{t.outflows}</th>}
                </tr>
              </thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.monthIndex}>
                    <th scope="row">{p.monthIndex}</th>
                    <td className="cifra">{formatCop(p.cajaBase, language)}</td>
                    <td className="cifra">{formatCop(p.cajaConservadora, language)}</td>
                    <td className="cifra">{formatCop(p.cajaAgresiva, language)}</td>
                    {hasOutflows && (
                      <td className="cifra">
                        {p.capexAplicado > 0 ? formatCop(-p.capexAplicado, language) : ''}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      <div className="max-w-3xl text-sm text-n-700">
        <dl className="flex flex-col gap-1">
          {t.factors.map(([name, text]) => (
            <div key={name}>
              <dt className="inline font-semibold text-n-1000">{name}:</dt> <dd className="inline">{text}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-1" data-testid="futuro-ipc-assumption">
          {language === 'es' ? ipc.labelEs : ipc.labelEn}
        </p>
      </div>

      {balance && points.length > 0 && (
        <>
          <div className="flex max-w-2xl flex-col gap-1.5">
            <label htmlFor={growthId} className="text-sm font-medium text-n-1000">
              {t.growth}
            </label>
            <input
              id={growthId}
              type="number"
              min={-MAX_GROWTH}
              max={MAX_GROWTH}
              step={1}
              value={growthText}
              onChange={(e) => setGrowthText(e.target.value)}
              aria-describedby={`${growthId}-help`}
              className={`${FIELD} max-w-28 text-right tabular-nums`}
            />
            <p id={`${growthId}-help`} className="text-sm text-n-700">
              {t.growthHelp}
            </p>
          </div>
          <CashEvents events={events} onAdd={addEvent} onRemove={removeEvent} />
        </>
      )}
    </div>
  );
}
