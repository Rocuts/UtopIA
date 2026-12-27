// I3-4 — remanentes de UI de los indicadores (fase 2, auditoría 2026-09-24).
//
//   (a) valoracion-24: el runway decía «conservador (−15%) y agresivo (+10%)» a
//       mano; ahora sale de RUNWAY_ESCENARIOS (los mismos factores con que
//       buildRunway calcula las series).
//   (b) ratios-kpis-27: saldos de base sin idioma y razón corriente con
//       toFixed(2) ("1.25" en español, que se lee como mil doscientos).
//   (c) CashEvents: campos con text-n-100 sobre bg-n-900/60 (polaridad
//       invertida; placeholder fantasma) y tintas gold-300/gold-400/red-400.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';

import type { CapexEvent } from '@/lib/pillars/futuro-bars';

const { chart, lang } = vi.hoisted(() => ({
  chart: { options: [] as Array<Record<string, unknown>> },
  lang: { current: 'es' as 'es' | 'en' },
}));

vi.mock('echarts-for-react/lib/core', () => ({
  default: (props: { option: Record<string, unknown> }) => {
    chart.options.push(props.option);
    return null;
  },
}));
vi.mock('@/lib/charts/setup', () => ({ echarts: { registerTheme: () => undefined } }));
vi.mock('@/hooks/useCapexEvents', () => ({
  useCapexEvents: () => ({ events: [], addEvent: vi.fn(), removeEvent: vi.fn() }),
}));
vi.mock('@/context/LanguageContext', () => ({
  useLanguage: () => ({ language: lang.current }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

import { runwayProjectionTexts } from '@/components/charts/RunwayProjection';
import { buildRunway, RUNWAY_ESCENARIOS } from '@/lib/kpis/runway';
import { buildEscudoBarSeries } from '@/lib/pillars/escudo-bars';
import { aggregatePillars } from '@/lib/pillars/service';
import { buildValorBarSeries } from '@/lib/pillars/valor-bars';
import type { MonteCarloResult } from '@/lib/pillars/types';
import { CashEvents } from '../CashEvents';
import { buildExampleBalance } from '../example-balance';
import { formatIndicator } from '../indicator-rows';
import { MonteCarloHistogram, monteCarloPct } from '../MonteCarloHistogram';
import { PillarsCommandCenter } from '../PillarsCommandCenter';

function text(node: ReactNode): string {
  return renderToStaticMarkup(<>{node}</>)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ');
}

const lastOption = () => chart.options[chart.options.length - 1];

const balance = buildExampleBalance();
const report = {
  demo: false as const,
  pillars: aggregatePillars({ snapshot: balance.primary, comparative: balance.comparative ?? undefined }),
  valorTrend: buildValorBarSeries(balance),
  escudoTrend: buildEscudoBarSeries(balance),
  balance,
};

beforeEach(() => {
  chart.options = [];
  lang.current = 'es';
});

describe('(a) supuestos del runway desde RUNWAY_ESCENARIOS (valoracion-24)', () => {
  const runway = buildRunway({
    ingresosPeriodo: 1_200,
    egresosPeriodo: 1_300,
    cajaInicial: 500,
    meses: 12,
    desde: new Date('2026-01-01T00:00:00Z'),
  });

  it('en: los porcentajes salen de los mismos factores', () => {
    const s = runwayProjectionTexts('en').scenarios.map((x) => x.label).join(' ');
    const pct = (f: number) => Math.round(Math.abs(f - 1) * 100);
    expect(s).toContain(`revenue −${pct(RUNWAY_ESCENARIOS.conservador.factorIngresos)}%`);
    expect(s).toContain(`revenue +${pct(RUNWAY_ESCENARIOS.agresivo.factorIngresos)}%`);
    expect(s).toContain('not a forecast');
  });

  it('el informe muestra los supuestos junto a la proyección (es/en)', () => {
    const es = text(<PillarsCommandCenter {...report} runway={runway} />);
    expect(es).toContain(RUNWAY_ESCENARIOS.conservador.rotulo);
    expect(es).toContain(RUNWAY_ESCENARIOS.agresivo.rotulo);
    expect(es).not.toContain('conservador (−15%) y agresivo (+10%)');
    lang.current = 'en';
    const en = text(<PillarsCommandCenter {...report} runway={runway} />);
    expect(en).toContain('Projected cash over 36 months');
    expect(en).toContain('expenses unchanged (not a forecast)');
  });
});

describe('(b) saldos de base y razones con el formato del idioma (ratios-kpis-27)', () => {
  it('los saldos siguen el idioma', () => {
    expect(text(<PillarsCommandCenter {...report} />)).toContain('$468.000.000');
    lang.current = 'en';
    const en = text(<PillarsCommandCenter {...report} />);
    expect(en).toContain('$468,000,000');
    expect(en).not.toContain('$468.000.000');
  });

  it('un periodo sin ingresos registrados dice N/D en español y N/A en inglés', () => {
    const fila = (t: string, name: string) => t.slice(t.indexOf(name), t.indexOf(name) + 60);
    expect(fila(text(<PillarsCommandCenter {...report} valorTrend={[]} />), 'Ingresos netos de devoluciones')).toContain('N/D');
    lang.current = 'en';
    expect(fila(text(<PillarsCommandCenter {...report} valorTrend={[]} />), 'Revenue net of returns')).toContain('N/A');
  });

  it('razones y montos con el formato del idioma, no toFixed(2)', () => {
    expect(formatIndicator(1.254, 'ratio', 'es')).toBe('1,25');
    expect(formatIndicator(1.254, 'ratio', 'en')).toBe('1.25');
    expect(formatIndicator(1.5, 'ratio', 'es')).toBe('1,50');
    // Re-auditoría 2026-09-24 (ICU-07): los montos también siguen el idioma.
    expect(formatIndicator(1_234_567, 'cop', 'es')).toBe('$1.234.567');
    expect(formatIndicator(1_234_567, 'cop', 'en')).toBe('$1,234,567');
    expect(formatIndicator(-1_234_567, 'cop', 'en')).toBe('($1,234,567)');
  });
});

describe('(b) MonteCarloHistogram: porcentajes con el separador del idioma (ratios-kpis-27)', () => {
  const dist = { p10: -0.041, p50: 0.125, p90: 0.3, mean: 0.131, stdev: 0.1 };
  const result: MonteCarloResult = {
    iterations: 1000,
    cajaFinal: dist,
    utilidadAcumulada: dist,
    roiProbabilistico: dist,
    roiHistograma: [
      { from: -0.1, to: 0.1, count: 400 },
      { from: 0.1, to: 0.3, count: 600 },
    ],
    probabilidadQuiebre12m: 0.125,
    mesQuiebreMediano: null,
    inversionPPE: 1_000_000,
    seed: 42,
    supuestos: {
      distribucion: 'normal-iid-mensual',
      variable: 'ingresos',
      ingresoSigmaMensual: 0.15,
      horizonteMeses: 12,
      iteraciones: 1000,
      semilla: 42,
      mesesBase: 12,
      exclusionesEs: '',
      exclusionesEn: '',
    },
    generatedAt: '2026-09-24T00:00:00Z',
  };

  it('helper: coma decimal en español, punto en inglés', () => {
    expect(monteCarloPct(0.125, 'es')).toBe('12,5%');
    expect(monteCarloPct(-0.041, 'es')).toBe('-4,1%');
    expect(monteCarloPct(0.125, 'en')).toBe('12.5%');
  });

  it('tabla, probabilidad de quiebre, eje, tooltip y marcas usan el idioma', () => {
    const es = text(<MonteCarloHistogram result={result} language="es" />);
    expect(es).toContain('En el 12,5% de los casos la caja se agota antes de 12 meses.');
    expect(es).toContain('-4,1%');
    expect(es).toContain('13,1%');
    expect(es).not.toMatch(/\d\.\d%/);
    const opt = lastOption() as unknown as {
      xAxis: { data: string[] };
      tooltip: { formatter: (p: unknown) => string };
      series: Array<{ markLine: { data: Array<{ label: { formatter: string } }> } }>;
    };
    expect(opt.xAxis.data).toEqual(['0,0%', '20,0%']);
    expect(opt.tooltip.formatter([{ dataIndex: 1 }])).toContain('10,0% – 30,0%');
    expect(opt.tooltip.formatter([{ dataIndex: 1 }])).toContain('(60,0%)');
    expect(opt.series[0].markLine.data.map((d) => d.label.formatter)).toEqual(['Mediana 12,5%']);
    const en = text(<MonteCarloHistogram result={result} language="en" />);
    expect(en).toContain('In 12.5% of cases cash runs out within 12 months.');
  });
});

describe('(c) CashEvents: tintas por rol (polaridad, CLAUDE.md)', () => {
  const events: CapexEvent[] = [{ id: 'a', name: 'Maquinaria', monthOffset: 2, amountCop: 1_200_000_000 }];
  const html = () => renderToStaticMarkup(<CashEvents events={events} onAdd={vi.fn()} onRemove={vi.fn()} />);

  it('los campos usan tinta primaria sobre superficie de nivel n-0; placeholder no más tenue que n-400', () => {
    const inputs = html().match(/<input[^>]*>/g) ?? [];
    expect(inputs).toHaveLength(3);
    for (const input of inputs) {
      expect(input).toContain('text-n-1000');
      expect(input).toMatch(/bg-n-0(?![\w/])/);
      expect(input).not.toMatch(/bg-n-900|text-n-100\b/);
      const ph = /placeholder:text-n-(\d+)/.exec(input);
      expect(Number(ph?.[1])).toBeGreaterThanOrEqual(400);
    }
  });

  it('ninguna tinta legible usa peldaños de superficie ni acentos tenues', () => {
    const out = html();
    // n-100..n-400 como tinta (sin prefijo placeholder:) y los acentos claros.
    expect(out).not.toMatch(/(?<!placeholder:)(?<![a-z-])text-n-(?:100|200|300|400)\b/);
    expect(out).not.toMatch(/text-gold-(?:200|300|400)\b|text-red-400/);
    expect(out).not.toContain('bg-n-900/40');
  });
});
