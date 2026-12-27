'use client';

/**
 * Escenarios: simulador determinista. Tres sendas (pesimista, base, optimista)
 * sobre supuestos que la persona ajusta; no usa datos de la empresa ni estima
 * probabilidades (auditoría valoracion-23). Los cálculos son locales y puros.
 */
import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { MoneyInput } from '@/components/workspace/areas/shared/MoneyInput';
import { AreaShell } from '@/components/workspace/layouts/AreaShell';
import { useLanguage } from '@/context/LanguageContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { formatBigCop, formatCop, formatDecimal, formatPct, type FormatLanguage } from '@/lib/charts/format';
import { cn } from '@/lib/utils';

// ─── Modelo ──────────────────────────────────────────────────────────────────

interface Scenario {
  key: 'pesimista' | 'base' | 'optimista';
  es: string;
  en: string;
  /** Cambio relativo sobre el crecimiento declarado. */
  growthMod: number;
  /** Puntos que se suman a los costos variables. */
  costMod: number;
  /** Puntos que se suman al margen EBITDA. */
  ebitdaMod: number;
  color: string;
  /** Trazo propio: la serie se distingue también sin color. */
  dash?: string;
}

const SCENARIOS: Scenario[] = [
  { key: 'pesimista', es: 'Pesimista', en: 'Pessimistic', growthMod: -0.35, costMod: 0.04, ebitdaMod: -0.04, color: 'var(--color-wine-400)', dash: '2 5' },
  { key: 'base', es: 'Base', en: 'Base', growthMod: 0, costMod: 0, ebitdaMod: 0, color: 'var(--color-info)' },
  { key: 'optimista', es: 'Optimista', en: 'Optimistic', growthMod: 0.45, costMod: -0.03, ebitdaMod: 0.05, color: 'var(--color-gold-600)', dash: '9 5' },
];

const YEARS = 5;
const OVERHEAD_RATE = 0.12;
const CAPEX_RATE = 0.08;

interface Controls {
  /** Crecimiento anual de ingresos en el escenario base (0-1). */
  revenueGrowth: number;
  /** Costos variables como parte de los ingresos (0-1). */
  variableCostRate: number;
  /** Ingresos del año 0 (COP): supuesto, no dato del cliente. null = vacío. */
  baseRevenue: number | null;
}

const DEFAULT_CONTROLS: Controls = {
  revenueGrowth: 0.12,
  variableCostRate: 0.58,
  baseRevenue: 5_000_000_000,
};

interface Output {
  scenario: Scenario;
  growth: number;
  costRate: number;
  ebitdaMargin: number;
  /** Ingresos de los años 1 a 5; null sin ingresos del año 0. */
  revenueByYear: number[] | null;
  /** Σ (EBITDA − capex) de los años 1 a 5. NO es caja: sin impuestos,
   *  capital de trabajo ni caja inicial. */
  ebitdaMenosCapex: number | null;
}

function computeScenario(ctrl: Controls, s: Scenario): Output {
  const growth = Math.max(-0.3, ctrl.revenueGrowth * (1 + s.growthMod));
  const costRate = Math.min(0.95, Math.max(0.1, ctrl.variableCostRate + s.costMod));
  const ebitdaMargin = Math.max(0.02, Math.min(0.55, 1 - costRate - OVERHEAD_RATE + s.ebitdaMod));
  if (ctrl.baseRevenue === null) {
    return { scenario: s, growth, costRate, ebitdaMargin, revenueByYear: null, ebitdaMenosCapex: null };
  }
  const revenueByYear: number[] = [];
  let revenue = ctrl.baseRevenue;
  for (let y = 1; y <= YEARS; y++) {
    revenue *= 1 + growth;
    revenueByYear.push(revenue);
  }
  const ebitdaMenosCapex = revenueByYear.reduce((sum, r) => sum + r * ebitdaMargin - r * CAPEX_RATE, 0);
  return { scenario: s, growth, costRate, ebitdaMargin, revenueByYear, ebitdaMenosCapex };
}

// ─── Pantalla ────────────────────────────────────────────────────────────────

export default function EscenariosPage() {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const esc = t.elite.dataStatus.escenarios;
  const nd = t.elite.dataStatus.notAvailable;
  const router = useRouter();
  const { setActiveCaseType, setActiveMode, startNewConsultation } = useWorkspace();
  const id = useId();

  const [controls, setControls] = useState<Controls>(DEFAULT_CONTROLS);
  const outputs = SCENARIOS.map((s) => computeScenario(controls, s));

  const openConsultation = () => {
    setActiveCaseType('general_chat');
    setActiveMode('chat');
    startNewConsultation('financial-intelligence');
    router.push('/workspace');
  };

  const cop = (n: number | null | undefined) => (n == null ? nd : formatCop(n, language));
  const pct = (n: number) => formatPct(n, 1, language);
  const assumptions: { label: string; cell: (o: Output) => string }[] = [
    { label: es ? 'Crecimiento anual' : 'Annual growth', cell: (o) => pct(o.growth) },
    { label: es ? 'Costos variables' : 'Variable costs', cell: (o) => pct(o.costRate) },
    {
      label: es ? 'Ajuste al margen, en puntos' : 'Margin adjustment, in points',
      cell: ({ scenario: { ebitdaMod } }) =>
        `${ebitdaMod > 0 ? '+' : ''}${formatDecimal(ebitdaMod * 100, 0, language)}`,
    },
  ];

  return (
    <AreaShell areaAccent="futuro">
      <SectionHeader titleAs="h1" title={t.elite.areas.futuro.submodules.escenarios.title} subtitle={esc.subtitle} />
      <p role="note" className="mt-2 text-md font-medium text-n-1000">{esc.badge}</p>

      <div className="mt-8 grid gap-x-14 gap-y-12 xl:grid-cols-[19rem_minmax(0,1fr)]">
        <form onSubmit={(e) => e.preventDefault()} aria-labelledby={`${id}-inputs`}>
          <div className="flex items-center justify-between gap-3">
            <h2 id={`${id}-inputs`} className="font-heading text-xl text-n-1000">
              {es ? 'Supuestos' : 'Assumptions'}
            </h2>
            <Button type="button" variant="ghost" size="sm" className="max-md:h-10" onClick={() => setControls(DEFAULT_CONTROLS)}>
              {es ? 'Restablecer' : 'Reset'}
            </Button>
          </div>

          <div className="mt-4 flex flex-col gap-6">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-revenue`} className="text-sm font-medium text-n-1000">
                {esc.baseRevenue}, {es ? 'en pesos' : 'in COP'}
              </label>
              <MoneyInput
                id={`${id}-revenue`}
                value={controls.baseRevenue}
                onChange={(v) => setControls((c) => ({ ...c, baseRevenue: v }))}
              />
            </div>
            <Slider
              id={`${id}-growth`}
              label={es ? 'Crecimiento anual de ingresos' : 'Annual revenue growth'}
              value={controls.revenueGrowth}
              min={-0.1}
              max={0.4}
              step={0.005}
              format={pct}
              onChange={(v) => setControls((c) => ({ ...c, revenueGrowth: v }))}
            />
            <Slider
              id={`${id}-costs`}
              label={es ? 'Costos variables sobre ingresos' : 'Variable costs over revenue'}
              value={controls.variableCostRate}
              min={0.2}
              max={0.85}
              step={0.01}
              format={pct}
              onChange={(v) => setControls((c) => ({ ...c, variableCostRate: v }))}
            />
          </div>

          <h3 className="mt-8 text-lg font-semibold text-n-1000">{es ? 'Fijos en el modelo' : 'Fixed in the model'}</h3>
          <dl className="mt-2 border-t border-n-200 text-sm">
            {[
              [es ? 'Gastos generales' : 'Overhead', es ? `${pct(OVERHEAD_RATE)} de los ingresos` : `${pct(OVERHEAD_RATE)} of revenue`],
              [es ? 'Inversión en activos (capex)' : 'Capital expenditure', es ? `${pct(CAPEX_RATE)} de los ingresos` : `${pct(CAPEX_RATE)} of revenue`],
              [es ? 'Impuestos y capital de trabajo' : 'Taxes and working capital', es ? 'No incluidos' : 'Not included'],
            ].map(([term, value]) => (
              <div key={term} className="flex justify-between gap-4 border-b border-n-200 py-2">
                <dt className="text-n-700">{term}</dt>
                <dd className="text-right text-n-1000">{value}</dd>
              </div>
            ))}
          </dl>
        </form>

        <section aria-labelledby={`${id}-results`} className="min-w-0">
          <h2 id={`${id}-results`} className="font-heading text-xl text-n-1000">
            {es ? 'Resultado por escenario' : 'Result by scenario'}
          </h2>
          <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-labelledby={`${id}-results`}>
            <table className="tabla min-w-[38rem]">
              <thead>
                <tr>
                  <th scope="col">{es ? 'Pesos' : 'COP'}</th>
                  {SCENARIOS.map((s) => (
                    <th key={s.key} scope="col" className="cifra">{s[language]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {assumptions.map((row) => (
                  <tr key={row.label}>
                    <th scope="row" className="text-n-700!">{row.label}</th>
                    {outputs.map((o) => (
                      <td key={o.scenario.key} className="cifra text-n-700">{row.cell(o)}</td>
                    ))}
                  </tr>
                ))}
                {Array.from({ length: YEARS }, (_, i) => (
                  <tr key={i}>
                    <th scope="row">{es ? `Ingresos del año ${i + 1}` : `Year ${i + 1} revenue`}</th>
                    {outputs.map((o) => (
                      <td key={o.scenario.key} className="cifra text-n-1000">{cop(o.revenueByYear?.[i])}</td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <th scope="row">{es ? 'Margen EBITDA' : 'EBITDA margin'}</th>
                  {outputs.map((o) => (
                    <td key={o.scenario.key} className="cifra text-n-1000">{pct(o.ebitdaMargin)}</td>
                  ))}
                </tr>
                <tr className="total">
                  <th scope="row">{esc.cumulativeLabel}</th>
                  {outputs.map((o) => (
                    <td key={o.scenario.key} className="cifra">{cop(o.ebitdaMenosCapex)}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          <h3 className="mt-10 text-lg font-semibold text-n-1000">
            {es ? 'Ingresos en cinco años' : 'Revenue over five years'}
          </h3>
          {controls.baseRevenue === null ? (
            <p className="mt-2 text-md text-n-700">
              {es ? 'Escriba los ingresos del año 0 para ver la gráfica.' : 'Enter year 0 revenue to see the chart.'}
            </p>
          ) : (
            <>
              <RevenueChart outputs={outputs} baseRevenue={controls.baseRevenue} language={language} className="max-sm:hidden" />
              <RevenueChart outputs={outputs} baseRevenue={controls.baseRevenue} language={language} compact className="sm:hidden" />
            </>
          )}
        </section>
      </div>

      <section aria-labelledby={`${id}-own`} className="mt-14 max-w-2xl">
        <h2 id={`${id}-own`} className="font-heading text-xl text-n-1000">
          {es ? 'Un caso propio' : 'Your own case'}
        </h2>
        <p className="mt-1 text-md leading-normal text-n-700">
          {es
            ? 'Un competidor nuevo, un cambio de norma, otra línea de negocio: descríbalo en una consulta y pida su efecto en cada escenario.'
            : 'A new competitor, a rule change, another business line: describe it in a consultation and ask for its effect on each scenario.'}
        </p>
        <Button type="button" variant="secondary" className="mt-4" onClick={openConsultation}>
          {es ? 'Abrir consulta' : 'Open consultation'}
        </Button>
      </section>
    </AreaShell>
  );
}

interface SliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}

function Slider({ id, label, value, min, max, step, format, onChange }: SliderProps) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <label htmlFor={id} className="font-medium text-n-1000">{label}</label>
        <output htmlFor={id} className="font-semibold tabular-nums text-n-1000">{format(value)}</output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={format(value)}
        className="h-10 w-full cursor-pointer accent-n-900 focus-visible:outline-2 focus-visible:outline-gold-500"
      />
    </div>
  );
}

// ─── Gráfica ─────────────────────────────────────────────────────────────────

const H = 280;
const PAD = { left: 74, right: 88, top: 12, bottom: 30 };

/** Marcas redondas (1, 2, 2,5 o 5 por potencia de diez) desde 0 hasta cubrir `max`. */
function axisTicks(max: number): number[] {
  const power = 10 ** Math.floor(Math.log10(max / 4));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s * 4 >= max) ?? 10 * power;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

function RevenueChart({
  outputs,
  baseRevenue,
  language,
  compact = false,
  className,
}: {
  outputs: Output[];
  baseRevenue: number;
  language: FormatLanguage;
  /** Trazado para el ancho de un teléfono, con el mismo cuerpo de letra. */
  compact?: boolean;
  className?: string;
}) {
  const W = compact ? 352 : 720;
  const es = language === 'es';
  const series = outputs.map((o) => ({ ...o, points: [baseRevenue, ...(o.revenueByYear ?? [])] }));
  const ticks = axisTicks(Math.max(...series.flatMap((s) => s.points), 1));
  const max = ticks[ticks.length - 1];
  const x = (year: number) => PAD.left + (year * (W - PAD.left - PAD.right)) / YEARS;
  const y = (v: number) => H - PAD.bottom - (Math.max(v, 0) / max) * (H - PAD.top - PAD.bottom);

  // Rótulos al final de cada línea, separados cuando las líneas se juntan.
  const labels = series
    .map((s) => ({ scenario: s.scenario, y: y(s.points[YEARS]) }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 16);
  const overflow = labels[labels.length - 1].y - (H - PAD.bottom);
  if (overflow > 0) labels.forEach((l) => (l.y -= overflow));

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={cn('mt-3 h-auto w-full', className)}
      role="img"
      aria-label={
        es
          ? 'Ingresos del año 0 al año 5 en los tres escenarios; las cifras están en la tabla anterior'
          : 'Revenue from year 0 to year 5 under the three scenarios; the figures are in the table above'
      }
    >
      {ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={PAD.left}
            x2={W - PAD.right}
            y1={y(tick)}
            y2={y(tick)}
            stroke={tick === 0 ? 'var(--color-n-900)' : 'var(--color-n-200)'}
          />
          <text x={PAD.left - 10} y={y(tick) + 4} textAnchor="end" fontSize={12} fill="var(--color-n-600)">
            {formatBigCop(tick, language)}
          </text>
        </g>
      ))}
      {Array.from({ length: YEARS + 1 }, (_, year) => (
        <text key={year} x={x(year)} y={H - 10} textAnchor="middle" fontSize={12} fill="var(--color-n-600)">
          {es ? `Año ${year}` : `Year ${year}`}
        </text>
      ))}
      {series.map(({ scenario, points }) => (
        <g key={scenario.key}>
          <polyline
            points={points.map((v, year) => `${x(year)},${y(v)}`).join(' ')}
            fill="none"
            stroke={scenario.color}
            strokeWidth={2.5}
            strokeDasharray={scenario.dash}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {points.map((v, year) => (
            <circle key={year} cx={x(year)} cy={y(v)} r={4} fill={scenario.color} stroke="var(--color-n-0)" strokeWidth={2}>
              <title>
                {`${scenario[language]}, ${es ? 'año' : 'year'} ${year}: ${formatCop(v, language)}`}
              </title>
            </circle>
          ))}
        </g>
      ))}
      {labels.map((l) => (
        <text key={l.scenario.key} x={W - PAD.right + 12} y={l.y + 4} fontSize={13} fontWeight={600} fill="var(--color-n-1000)">
          {l.scenario[language]}
        </text>
      ))}
    </svg>
  );
}
