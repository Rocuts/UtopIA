// ratios-kpis-27 (parte UI) — tablas de indicadores y proyección de caja.
//
// Las vistas tenían formateadores propios con sufijo 'B' ("$2,4B", que en
// español se lee como dos BILLONES = 10^12), punto decimal ("15.6%", "1.25") y
// negativos con "−$". Ahora todas usan lib/charts/format:
//   - es: "$2,4 mil M", "15,6%", "1,25", negativos "($1,5 M)".
//   - en: "$2.4B", "15.6%", "1.25" (B = 10^9 en inglés, sin ambigüedad).
// Las tablas muestran el peso completo; los ejes, la forma corta.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';

import type { ExecutiveCard, PillarsResult, PillarStatus } from '@/lib/pillars/types';
import type { CapexEvent, FuturoBarSeries } from '@/lib/pillars/futuro-bars';

const { chart, lang } = vi.hoisted(() => ({
  chart: { option: null as null | Record<string, unknown> },
  lang: { current: 'es' as 'es' | 'en' },
}));

vi.mock('echarts-for-react/lib/core', () => ({
  default: (props: { option: Record<string, unknown> }) => {
    chart.option = props.option;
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

import { CashEvents } from '../CashEvents';
import { CashProjection } from '../CashProjection';
import { IndicatorTable } from '../IndicatorTable';
import { buildIndicatorTopics } from '../indicator-rows';

function text(node: ReactNode): string {
  return renderToStaticMarkup(<>{node}</>)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ');
}

function card(key: string, unit: ExecutiveCard['unit'], value: number | null, delta: number | null): ExecutiveCard {
  return {
    key: key as ExecutiveCard['key'],
    labelEs: key,
    labelEn: key,
    value,
    unit,
    color: 'blue',
    status: 'healthy' as PillarStatus,
    deltaVsComparative: delta,
    descriptionEs: 'd',
    descriptionEn: 'd',
    formulaEs: 'f',
    formulaEn: 'f',
  };
}

function pillars(cards: {
  valor?: ExecutiveCard[];
  verdad?: ExecutiveCard[];
  futuro?: ExecutiveCard[];
  escudo?: ExecutiveCard[];
}): PillarsResult {
  const area = (name: string, list: ExecutiveCard[] = []) => ({
    kpis: [],
    [`${name}Cards`]: Object.fromEntries(list.map((c) => [c.key, c])),
  });
  return {
    escudo: area('escudo', cards.escudo),
    valor: area('valor', cards.valor),
    verdad: area('verdad', cards.verdad),
    futuro: area('futuro', cards.futuro),
  } as unknown as PillarsResult;
}

/** Las cinco tablas del informe, en texto. */
function report(result: PillarsResult, language: 'es' | 'en', previousPeriod: string | null = '2024'): string {
  return text(
    Object.entries(buildIndicatorTopics({ pillars: result }, language)).map(([key, rows]) => (
      <IndicatorTable
        key={key}
        caption={key}
        rows={rows}
        language={language}
        period="2025"
        previousPeriod={previousPeriod}
      />
    )),
  );
}

/** Sufijo B pegado a un número ("2,4B", "$3.0B") o punto decimal en es. */
const B_SUFFIX = /\d\s?B\b/;

beforeEach(() => {
  chart.option = null;
  lang.current = 'es';
});

describe('Rentabilidad', () => {
  const result = pillars({
    valor: [
      card('ebitda', 'cop', 2_400_000_000, 1_500_000_000),
      card('waoo', 'pct', 0.156, 0.021),
      card('ratio', 'ratio', 1.254, 0.05),
      card('fcf', 'cop', -1_500_000, null),
    ],
  });

  it('es: puntos de miles, coma decimal y negativos entre paréntesis', () => {
    const t = report(result, 'es');
    expect(t).toContain('$2.400.000.000');
    expect(t).toContain('$900.000.000'); // periodo anterior = valor − cambio
    expect(t).toContain('+$1.500.000.000');
    expect(t).toContain('15,6%');
    expect(t).toContain('13,5%');
    expect(t).toContain('+2,1 pp');
    expect(t).toContain('1,25');
    expect(t).toContain('+0,05');
    expect(t).toContain('($1.500.000)');
    expect(t).not.toMatch(B_SUFFIX);
    expect(t).not.toMatch(/\d\.\d%|−\$/);
  });

  it('en: comas de miles y punto decimal', () => {
    const t = report(result, 'en');
    expect(t).toContain('$2,400,000,000');
    expect(t).toContain('+$1,500,000,000');
    expect(t).toContain('15.6%');
    expect(t).toContain('1.25');
    expect(t).toContain('($1,500,000)');
  });
});

describe('Calidad, proyección, impuestos y liquidez', () => {
  it('Diferencia del balance en COP sin B', () => {
    const t = report(
      pillars({ verdad: [card('ecuacion_maestra', 'cop', -3_000_000_000, 2_000_000_000)] }),
      'es',
    );
    expect(t).toContain('($3.000.000.000)');
    expect(t).toContain('($5.000.000.000)');
    expect(t).toContain('+$2.000.000.000');
    expect(t).not.toMatch(B_SUFFIX);
  });

  it('Proyección e impuestos: COP y porcentaje con formato es-CO', () => {
    const t = report(
      pillars({
        futuro: [
          card('cagr', 'pct', 0.123, -0.01),
          card('provision_tributaria', 'cop', 1_200_000_000, 150_000_000),
          card('capacidad_inversion', 'ratio', 0.5, null),
        ],
      }),
      'es',
    );
    expect(t).toContain('12,3%');
    expect(t).toContain('−1,0 pp');
    expect(t).toContain('$1.200.000.000');
    expect(t).toContain('+$150.000.000');
    expect(t).toContain('0,50');
    expect(t).not.toMatch(B_SUFFIX);
  });

  it('Liquidez: efectivo menos proveedores entre paréntesis y prueba ácida con coma', () => {
    const t = report(
      pillars({
        escudo: [
          card('autonomia', 'ratio', 45, null),
          card('cobertura_pasivos', 'ratio', 1.5, 0.25),
          card('reserva_fiscal', 'cop', null, null),
          card('brecha_escudo', 'cop', -2_500_000_000, -500_000_000),
        ],
      }),
      'es',
    );
    expect(t).toContain('45 días');
    expect(t).toContain('1,50');
    expect(t).toContain('+0,25');
    expect(t).toContain('($2.500.000.000)');
    expect(t).toContain('−$500.000.000');
    expect(t).not.toMatch(B_SUFFIX);
  });

  it('sin dato: N/D en español y N/A en inglés, nunca un cero ni un estado', () => {
    for (const [language, nd, other] of [['es', 'N/D', 'N/A'], ['en', 'N/A', 'N/D']] as const) {
      const rows = buildIndicatorTopics({ pillars: pillars({}) }, language).rentabilidad;
      const t = text(
        <IndicatorTable caption="r" rows={rows} language={language} period="2025" previousPeriod="2024" />,
      );
      expect(t.split(nd)).toHaveLength(rows.length + 1);
      expect(t).not.toContain(other);
      expect(rows.every((r) => r.value === null && r.change === null && r.status === null)).toBe(true);
      // Cada renglón sin dato dice qué falta.
      expect(rows.every((r) => r.detail.length > 0)).toBe(true);
    }
  });
});

describe('CashProjection — eje, tooltip y supuestos', () => {
  const series: FuturoBarSeries[] = [
    { label: 'M+1', monthIndex: 1, cajaBase: 2_400_000_000, cajaConservadora: -1_500_000, cajaAgresiva: 3_000_000_000, capexAplicado: 0 },
  ];

  function option() {
    return chart.option as unknown as {
      yAxis: { axisLabel: { formatter: (v: number) => string } };
      tooltip: { formatter: (p: unknown) => string };
    };
  }

  it('es: eje y tooltip con mil M y paréntesis', () => {
    renderToStaticMarkup(<CashProjection series={series} language="es" />);
    expect(option().yAxis.axisLabel.formatter(2_400_000_000)).toBe('$2,4 mil M');
    expect(option().yAxis.axisLabel.formatter(-1_500_000)).toBe('($1,5 M)');
    const tip = option().tooltip.formatter([{ dataIndex: 0 }]);
    expect(tip).toContain('$2,4 mil M');
    expect(tip).toContain('($1,5 M)');
    expect(tip).not.toMatch(B_SUFFIX);
  });

  it('en: escalas inglesas', () => {
    renderToStaticMarkup(<CashProjection series={series} language="en" />);
    expect(option().yAxis.axisLabel.formatter(2_400_000_000)).toBe('$2.4B');
  });

  it('es: los factores de escenario con coma decimal', () => {
    const t = text(<CashProjection series={series} language="es" />);
    expect(t).toContain('0,85×');
    expect(t).toContain('1,10×');
    expect(t).not.toMatch(B_SUFFIX);
  });

  // ratios-kpis-29 — el 4,5 % con que se indexan los gastos fijos es un supuesto
  // de escenario (describeIpcAssumption, P6): la vista lo rotula.
  it('es: muestra el 4,5 % como supuesto de escenario, no dato DANE ni meta BanRep', () => {
    const t = text(<CashProjection series={series} language="es" />);
    expect(t).toContain('Gastos fijos indexados al 4,5 % anual: supuesto de escenario');
    expect(t).toContain('no es un dato del DANE ni la meta del Banco de la República');
  });

  it('en: rótulo en inglés', () => {
    const t = text(<CashProjection series={series} language="en" />);
    expect(t).toContain('Fixed expenses indexed at 4.5% per year: scenario assumption');
  });
});

describe('CashEvents', () => {
  const events: CapexEvent[] = [
    { id: 'a', name: 'Maquinaria', monthOffset: 2, amountCop: 1_200_000_000 },
    { id: 'b', name: 'Préstamo', monthOffset: 3, amountCop: 450_000 },
  ];
  const props = { events, onAdd: vi.fn(), onRemove: vi.fn() };

  it('es: montos de la lista y total en pesos, sin B', () => {
    const t = text(<CashEvents {...props} />);
    expect(t).toContain('$1.200.000.000');
    expect(t).toContain('$450.000');
    expect(t).toMatch(/Total\s+\$1\.200\.450\.000/);
    expect(t).not.toMatch(B_SUFFIX);
  });

  it('en: separadores ingleses', () => {
    lang.current = 'en';
    const t = text(<CashEvents {...props} />);
    expect(t).toContain('$1,200,000,000');
    expect(t).toContain('$450,000');
  });
});
