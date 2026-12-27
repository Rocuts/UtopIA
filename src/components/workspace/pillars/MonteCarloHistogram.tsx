'use client';

/**
 * MonteCarloHistogram — escenario simulado: utilidad 12m / PPE neto.
 *
 * Auditoría valoracion-22: grafica el histograma EMPÍRICO de los retornos
 * simulados (`result.roiHistograma`), no una curva normal teórica; el texto usa
 * el N real (`result.iterations`) y muestra los supuestos (distribución, σ,
 * horizonte, N, semilla y exclusiones). Sin PPE (grupo 15) el retorno es N/D.
 */

import { useMemo } from 'react';
import ReactECharts from 'echarts-for-react/lib/core';

import { ChartContainer } from '@/components/charts/ChartContainer';
import { CHART_IMAGE } from '@/components/charts/chart-image';
import {
  axisLabel,
  baseOption,
  referenceLine,
  tooltipHtml,
  tooltipStyle,
  useChartInk,
} from '@/components/charts/chart-style';
import { formatPct } from '@/lib/charts/format';
import { echarts } from '@/lib/charts/setup';
import type { MonteCarloResult } from '@/lib/pillars/types';

export interface MonteCarloHistogramProps {
  result: MonteCarloResult;
  language: 'es' | 'en';
}

/** Porcentaje con el separador decimal del idioma: `12,5%` / `12.5%`. */
export function monteCarloPct(v: number, language: 'es' | 'en'): string {
  return formatPct(v, 1, language);
}

export function MonteCarloHistogram({ result, language }: MonteCarloHistogramProps) {
  const es = language === 'es';
  const ink = useChartInk();
  const roi = result.roiProbabilistico;
  const bins = useMemo(() => result.roiHistograma ?? [], [result.roiHistograma]);

  const option = useMemo(() => {
    if (!roi || bins.length === 0) return null;
    const pct = (v: number) => monteCarloPct(v, language);
    const labels = bins.map((b) => pct((b.from + b.to) / 2));
    const medianBin = bins.findIndex((b) => roi.p50 >= b.from && roi.p50 <= b.to);

    return {
      ...baseOption(ink),
      tooltip: {
        ...tooltipStyle(ink),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const first = (Array.isArray(params) ? params : [params])[0] as { dataIndex: number } | undefined;
          const bin = first && bins[first.dataIndex];
          if (!bin) return '';
          return tooltipHtml(`${es ? 'Retorno' : 'Return'} ${pct(bin.from)} – ${pct(bin.to)}`, [
            {
              name: es ? 'Simulaciones' : 'Simulations',
              value: `${bin.count.toLocaleString(es ? 'es-CO' : 'en-US')} (${pct(bin.count / result.iterations)})`,
            },
          ]);
        },
      },
      grid: { top: 28, right: 12, bottom: 0, left: 0, containLabel: true },
      xAxis: {
        type: 'category',
        data: labels,
        axisLabel: { ...axisLabel(ink), hideOverlap: true },
        axisLine: { lineStyle: { color: ink.muted } },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        splitNumber: 4,
        axisLabel: {
          ...axisLabel(ink),
          formatter: (v: number) => v.toLocaleString(es ? 'es-CO' : 'en-US'),
        },
        splitLine: { lineStyle: { color: ink.grid, type: 'solid' } },
      },
      series: [
        {
          type: 'bar',
          barCategoryGap: '8%',
          itemStyle: { color: ink.teal, borderRadius: [2, 2, 0, 0] },
          emphasis: { disabled: true },
          data: bins.map((b) => b.count),
          ...(medianBin >= 0
            ? {
                markLine: {
                  ...referenceLine(ink, ''),
                  data: [
                    {
                      xAxis: labels[medianBin],
                      label: {
                        position: 'end',
                        color: ink.text,
                        fontSize: 12,
                        fontFamily: ink.font,
                        formatter: `${es ? 'Mediana' : 'Median'} ${pct(roi.p50)}`,
                      },
                    },
                  ],
                },
              }
            : {}),
        },
      ],
    };
  }, [roi, bins, ink, es, language, result.iterations]);

  const pct = (v: number) => monteCarloPct(v, language);
  const n = result.iterations.toLocaleString(es ? 'es-CO' : 'en-US');
  const sup = result.supuestos;
  const sigma = (sup.ingresoSigmaMensual * 100).toFixed(0);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className="text-md font-semibold text-n-1000">
          {es ? 'Simulación de resultados a 12 meses' : '12-month results simulation'}
        </h3>
        <p className="mt-1 max-w-3xl text-sm text-n-700">
          {es
            ? `Se repite el año ${n} veces con ingresos mensuales al azar alrededor de los del periodo. En el ${pct(result.probabilidadQuiebre12m)} de los casos la caja se agota antes de 12 meses.`
            : `The year is repeated ${n} times with random monthly revenue around that of the period. In ${pct(result.probabilidadQuiebre12m)} of cases cash runs out within 12 months.`}
        </p>
      </div>

      {roi === null ? (
        <p className="text-sm text-n-700">
          {es
            ? 'Retorno: N/D. El balance no tiene propiedad, planta y equipo (grupo 15) para medirlo.'
            : 'Return: N/A. The balance has no property, plant and equipment (group 15) to measure it.'}
        </p>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <table className="tabla self-start">
            <caption className="mb-3 text-left text-sm font-semibold text-n-1000">
              {es
                ? 'Utilidad de 12 meses sobre propiedad, planta y equipo'
                : '12-month profit over property, plant and equipment'}
            </caption>
            <thead>
              <tr>
                <th scope="col">{es ? 'Resultado' : 'Outcome'}</th>
                <th scope="col" className="cifra">
                  {es ? 'Retorno' : 'Return'}
                </th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  [es ? 'Bajo: 1 de cada 10 casos queda por debajo' : 'Low: 1 in 10 cases falls below', roi.p10],
                  [es ? 'Mediana' : 'Median', roi.p50],
                  [es ? 'Alto: 1 de cada 10 casos queda por encima' : 'High: 1 in 10 cases lands above', roi.p90],
                  [es ? 'Promedio' : 'Average', roi.mean],
                ] as const
              ).map(([label, value]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td className="cifra">{pct(value)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <ChartContainer
            title={es ? 'Número de simulaciones por retorno' : 'Number of simulations by return'}
            height={280}
            empty={option === null}
            emptyLabel={es ? 'No hay simulaciones para graficar.' : 'There are no simulations to plot.'}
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
                  ? 'Distribución de los retornos simulados; los valores principales están en la tabla'
                  : 'Distribution of simulated returns; the main figures are in the table'
              }
              data-testid="chart-montecarlo-histogram"
            />
          </ChartContainer>
        </div>
      )}

      <p className="max-w-3xl text-sm text-n-700" data-testid="montecarlo-assumptions">
        {es
          ? `Supuestos: ingresos normales, independientes e iguales cada mes, desviación de ${sigma} %, horizonte de ${sup.horizonteMeses} meses, semilla ${sup.semilla}. ${sup.exclusionesEs}`
          : `Assumptions: normal, independent and identical monthly revenue, ${sigma}% deviation, ${sup.horizonteMeses}-month horizon, seed ${sup.semilla}. ${sup.exclusionesEn}`}
      </p>
    </div>
  );
}
