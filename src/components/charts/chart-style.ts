'use client';

/**
 * Estilo común de los gráficos. El lienzo de ECharts no resuelve variables CSS,
 * así que las tintas y la letra se leen ya calculadas de `globals.css`; los
 * valores de `echarts-theme` sólo cubren el render en servidor.
 */

import { useMemo } from 'react';

import { getTokens } from '@/lib/charts/echarts-theme';
import { useChartTheme, type ChartTheme } from '@/lib/charts/use-theme';

export interface ChartInk {
  /** Tinta de lectura y de la serie principal. */
  text: string;
  /** Ejes, leyenda y líneas de referencia. */
  muted: string;
  grid: string;
  surface: string;
  gold: string;
  teal: string;
  font: string;
}

function readInk(theme: ChartTheme): ChartInk {
  const fallback = getTokens(theme);
  const ink: ChartInk = {
    text: fallback.textPrimary,
    muted: fallback.textSecondary,
    grid: fallback.border,
    surface: fallback.bg,
    gold: fallback.gold,
    teal: fallback.info,
    font: 'system-ui, sans-serif',
  };
  if (typeof document === 'undefined') return ink;
  const css = getComputedStyle(document.documentElement);
  const token = (name: string, value: string) => css.getPropertyValue(name).trim() || value;
  return {
    text: token('--color-n-900', ink.text),
    muted: token('--color-n-700', ink.muted),
    grid: token('--color-n-200', ink.grid),
    surface: token('--color-n-0', ink.surface),
    gold: token('--color-gold-500', ink.gold),
    teal: token('--color-info', ink.teal),
    font: getComputedStyle(document.body).fontFamily || ink.font,
  };
}

export function useChartInk(): ChartInk {
  const theme = useChartTheme();
  return useMemo(() => readInk(theme), [theme]);
}

/** Opciones que comparten todos los gráficos: sin animación y con la letra de la página. */
export function baseOption(ink: ChartInk) {
  return {
    animation: false,
    textStyle: { fontFamily: ink.font, color: ink.text },
  };
}

export function axisLabel(ink: ChartInk) {
  return { color: ink.muted, fontSize: 12, fontFamily: ink.font };
}

export function legendStyle(ink: ChartInk) {
  return {
    top: 0,
    left: 0,
    icon: 'rect',
    itemWidth: 16,
    itemHeight: 3,
    itemGap: 20,
    textStyle: { color: ink.muted, fontSize: 13, fontFamily: ink.font },
  };
}

export function tooltipStyle(ink: ChartInk) {
  return {
    confine: true,
    backgroundColor: ink.surface,
    borderColor: ink.muted,
    borderWidth: 1,
    padding: [8, 12],
    textStyle: { color: ink.text, fontSize: 13, fontFamily: ink.font },
    extraCssText: 'border-radius:4px;box-shadow:none;',
  };
}

/** Línea de referencia: guiones en tinta secundaria, con su nombre al final. */
export function referenceLine(ink: ChartInk, label: string) {
  return {
    silent: true,
    symbol: 'none',
    lineStyle: { color: ink.muted, type: [6, 4], width: 1.5 },
    label: {
      position: 'insideStartTop',
      color: ink.muted,
      fontSize: 12,
      fontFamily: ink.font,
      formatter: label,
    },
  };
}

/** El texto del globo se inserta como HTML: lo que escribe el usuario va escapado. */
export function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

export interface TooltipRow {
  name: string;
  value: string;
  color?: string;
}

export function tooltipHtml(title: string, rows: TooltipRow[]): string {
  const body = rows
    .map(
      ({ name, value, color }) =>
        '<div style="display:flex;justify-content:space-between;gap:24px">' +
        `<span>${color ? `<span style="display:inline-block;width:12px;height:3px;margin-right:8px;vertical-align:middle;background:${color}"></span>` : ''}${escapeHtml(name)}</span>` +
        `<span style="font-variant-numeric:tabular-nums">${escapeHtml(value)}</span></div>`,
    )
    .join('');
  return `<strong>${escapeHtml(title)}</strong>${body}`;
}
