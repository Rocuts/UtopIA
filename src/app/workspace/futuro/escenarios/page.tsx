'use client';

/**
 * /workspace/futuro/escenarios — Modelado de Escenarios.
 *
 * - Hero + descripción (escenarios deterministas ilustrativos, base/optimista/pesimista,
 *   sensibilidad multivariada).
 * - Simulador visual: 3 escenarios side-by-side (Pesimista / Base / Optimista)
 *   con variables ajustables globalmente (crecimiento ingresos, costos
 *   variables). Output por escenario:
 *     Ingresos Año 3, Margen EBITDA, EBITDA − capex acumulado (sin probabilidades).
 * - Gráfico combinado SVG: 3 líneas proyectadas de ingresos 5 años bajo cada
 *   escenario (wine / neutral / gold).
 * - CTA: "Simular escenario personalizado" → chat + cálculos.
 *
 * Todos los cálculos son locales y puros. Sparklines, bars y line chart SVG
 * inline — ninguna lib externa.
 */

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
  ArrowLeft,
  TrendingUp,
  Minus as MinusIcon,
  Target,
  Wallet,
  Percent,
  Sliders,
  Sparkles,
  MessageSquare,
  ArrowRight,
} from 'lucide-react';

import { useLanguage } from '@/context/LanguageContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { cn } from '@/lib/utils';
import { EliteButton } from '@/components/ui/EliteButton';
import { EliteCard } from '@/components/ui/EliteCard';
import { SectionHeader } from '@/components/ui/SectionHeader';

// ─── Modelo de escenarios ────────────────────────────────────────────────────

type ScenarioKey = 'pesimista' | 'base' | 'optimista';

interface ScenarioModifier {
  key: ScenarioKey;
  label: string;
  labelEn: string;
  description: string;
  descriptionEn: string;
  /** Factor multiplicativo sobre crecimiento (escenario vs base). */
  growthMod: number;
  /** Shift (pp) sobre costos variables. */
  costMod: number;
  /** Shift (pp) sobre margen EBITDA pre-ajuste. */
  ebitdaMod: number;
  /** Accent dot color. */
  dotColor: string;
  /** Line color para el chart. */
  lineColor: string;
  /** Label emoji-free para aria. */
  accent: 'wine' | 'neutral' | 'gold';
}

const SCENARIOS: ScenarioModifier[] = [
  {
    key: 'pesimista',
    label: 'Pesimista',
    labelEn: 'Pessimistic',
    description: 'Crecimiento débil, costos crecen, consumo se contrae.',
    descriptionEn: 'Weak growth, costs rise, consumption contracts.',
    growthMod: -0.35,
    costMod: +0.04,
    ebitdaMod: -0.04,
    dotColor: 'var(--color-wine-400)',
    lineColor: 'var(--color-wine-400)',
    accent: 'wine',
  },
  {
    key: 'base',
    label: 'Base',
    labelEn: 'Base',
    // Sin "consenso BanRep": no hay fuente citada (valoracion-23).
    description: 'Escenario central con las entradas del simulador.',
    descriptionEn: 'Central scenario with the simulator inputs.',
    growthMod: 0,
    costMod: 0,
    ebitdaMod: 0,
    dotColor: 'var(--n-500)',
    lineColor: '#D4D4D4',
    accent: 'neutral',
  },
  {
    key: 'optimista',
    label: 'Optimista',
    labelEn: 'Optimistic',
    description: 'Ciclo expansivo, costos controlados, demanda robusta.',
    descriptionEn: 'Expansion cycle, controlled costs, robust demand.',
    growthMod: +0.45,
    costMod: -0.03,
    ebitdaMod: +0.05,
    dotColor: 'var(--gold-400)',
    lineColor: 'var(--gold-400)',
    accent: 'gold',
  },
];

// Auditoría valoracion-23: la inflación y la TRM sólo alimentaban una
// "probabilidad de éxito" inventada (probabilidades base 20/50/30 % menos
// penalizaciones ad hoc). Al retirarla no afectan ningún cálculo, así que se
// eliminan como entradas (una TRM fija de 4.120 tampoco es un dato vigente).
interface Controls {
  /** Crecimiento anual de ingresos en escenario base (0-1). */
  revenueGrowth: number;
  /** Costos variables como % de ingresos (0-1). */
  variableCostRate: number;
  /** Ingresos base ILUSTRATIVOS del Año 0 (COP) — supuesto, no dato del cliente. */
  baseRevenue: number;
}

const DEFAULT_CONTROLS: Controls = {
  revenueGrowth: 0.12,
  variableCostRate: 0.58,
  baseRevenue: 5_000_000_000,
};

// ─── Cálculos ────────────────────────────────────────────────────────────────

interface ScenarioOutput {
  scenario: ScenarioModifier;
  revenueByYear: number[]; // años 1..5
  ebitdaMargin: number; // final
  year3Revenue: number;
  /** Σ (EBITDA − capex 8 %) de los años 1..5. NO es caja: sin impuestos,
   *  capital de trabajo ni caja inicial. */
  ebitdaMenosCapex5y: number;
}

function computeScenario(ctrl: Controls, s: ScenarioModifier): ScenarioOutput {
  // Growth efectivo: base growth * (1 + growthMod) ajustado por inflación
  const effectiveGrowth = Math.max(-0.3, ctrl.revenueGrowth * (1 + s.growthMod));
  // Costos variables finales
  const costRate = Math.min(0.95, Math.max(0.1, ctrl.variableCostRate + s.costMod));
  // EBITDA margin base derivado: 1 - costRate - 0.12 (overhead) + modifier
  const ebitdaMargin = Math.max(0.02, Math.min(0.55, 1 - costRate - 0.12 + s.ebitdaMod));

  // Ingresos por año (compound growth)
  const revenueByYear: number[] = [];
  let rev = ctrl.baseRevenue;
  for (let y = 1; y <= 5; y++) {
    rev = rev * (1 + effectiveGrowth);
    revenueByYear.push(rev);
  }

  const year3Revenue = revenueByYear[2] ?? 0;

  // Σ (EBITDA − capex 8 %) — no es caja final (sin impuestos, capital de
  // trabajo ni caja inicial). Sin "probabilidad de éxito": el modelo es
  // determinista y no estima probabilidades (valoracion-23).
  const capexRate = 0.08;
  let acumulado = 0;
  for (const r of revenueByYear) {
    acumulado += r * ebitdaMargin - r * capexRate;
  }

  return {
    scenario: s,
    revenueByYear,
    ebitdaMargin,
    year3Revenue,
    ebitdaMenosCapex5y: acumulado,
  };
}

// ─── Format helpers ──────────────────────────────────────────────────────────

function formatCopShort(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  return `${sign}$${Math.round(abs).toLocaleString('es-CO')}`;
}

function formatPct(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return '0%';
  return `${(value * 100).toFixed(decimals)}%`;
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function EscenariosPage() {
  const { t, language } = useLanguage();
  const router = useRouter();
  const reduced = useReducedMotion();
  const { setActiveCaseType, setActiveMode, startNewConsultation } = useWorkspace();
  const futuro = t.elite.areas.futuro;
  const esc = t.elite.dataStatus.escenarios;
  const isEs = language === 'es';

  const [controls, setControls] = useState<Controls>(DEFAULT_CONTROLS);

  const outputs = useMemo<ScenarioOutput[]>(
    () => SCENARIOS.map((s) => computeScenario(controls, s)),
    [controls],
  );

  const handleLaunchChat = useCallback(() => {
    setActiveCaseType('general_chat');
    setActiveMode('chat');
    startNewConsultation('financial-intelligence');
    router.push('/workspace');
  }, [router, setActiveCaseType, setActiveMode, startNewConsultation]);

  const handleReset = useCallback(() => {
    setControls(DEFAULT_CONTROLS);
  }, []);

  const fade = (i: number) =>
    reduced
      ? {}
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: {
            duration: 0.45,
            delay: 0.05 + i * 0.06,
            ease: [0.16, 1, 0.3, 1] as const,
          },
        };

  return (
    <div
      className={cn(
        'relative w-full min-h-full overflow-y-auto',
      )}
    >
      {/* Ambient orbs (gold + wine mix) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-[15%] -right-[10%] w-[560px] h-[560px] rounded-full blur-[120px] opacity-28"
          style={{
            background:
              'radial-gradient(circle, rgb(var(--color-gold-500-rgb) / 0.38) 0%, rgb(var(--color-gold-500-rgb) / 0) 70%)',
          }}
        />
        <div
          className="absolute bottom-[5%] -left-[10%] w-[500px] h-[500px] rounded-full blur-[130px] opacity-22"
          style={{
            background:
              'radial-gradient(circle, rgba(114,47,55,0.35) 0%, rgba(114,47,55,0) 70%)',
          }}
        />
      </div>

      <div className="relative z-[1] max-w-[1240px] mx-auto px-6 md:px-10 pt-8 pb-24">
        {/* Back */}
        <motion.div {...fade(0)} className="mb-6">
          <Link
            href="/workspace/futuro"
            prefetch={false}
            className="inline-flex items-center gap-1.5 text-xs text-n-600 hover:text-gold-600 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
            <span>{isEs ? 'Volver a El Futuro' : 'Back to The Future'}</span>
          </Link>
        </motion.div>

        {/* Hero */}
        <motion.div {...fade(1)} className="mb-8">
          <SectionHeader
            eyebrow={isEs ? 'Modelado de Escenarios' : 'Scenario Modeling'}
            title={futuro.submodules.escenarios.title}
            subtitle={esc.subtitle}
            align="left"
            accent="gold"
            divider
          />
        </motion.div>

        {/* Narrative */}
        <motion.p
          {...fade(2)}
          className={cn(
            'font-serif-elite font-normal',
            'text-xl sm:text-xl md:text-2xl leading-[1.55]',
            'text-n-700 max-w-3xl mb-10',
          )}
        >
          {esc.narrative}
        </motion.p>

        <motion.p
          {...fade(2)}
          role="note"
          className="mb-8 inline-flex rounded-full border border-n-300 bg-n-100 px-3 py-1 text-xs font-medium text-n-800"
        >
          {esc.badge}
        </motion.p>

        {/* Controls */}
        <motion.div {...fade(3)} className="mb-8">
          <EliteCard variant="glass" padding="lg">
            <div className="flex items-center justify-between gap-4 mb-5 flex-wrap">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="shrink-0 inline-flex h-10 w-10 items-center justify-center rounded-md bg-[rgb(var(--color-gold-500-rgb)_/_0.14)] text-gold-600"
                >
                  <Sliders className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <div>
                  <span className="uppercase tracking-eyebrow text-xs font-medium text-gold-700">
                    {isEs ? 'Variables globales' : 'Global variables'}
                  </span>
                  <h2 className="font-serif-elite text-xl leading-tight text-n-1000">
                    {isEs
                      ? 'Ajuste los drivers del modelo'
                      : 'Adjust the model drivers'}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className={cn(
                  'inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md text-xs font-medium',
                  'bg-n-100 dark:bg-[rgba(10,10,10,0.6)] border border-[rgb(var(--color-gold-500-rgb)_/_0.25)] text-n-800',
                  'hover:border-gold-500 hover:text-n-800 transition-colors',
                  // El ring-offset sigue a la SUPERFICIE, no al modo (CLAUDE.md regla 4).
                  // `ring-offset-n-1000` es el extremo de TINTA: pintaba un marco casi negro
                  // alrededor del botón al enfocarlo con Tab sobre página crema. n-0 es el
                  // papel de cada tema, así que la banda desaparece en ambos.
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 focus-visible:ring-offset-2 focus-visible:ring-offset-n-0',
                )}
              >
                <MinusIcon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                {isEs ? 'Restablecer' : 'Reset'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <SliderControl
                label={isEs ? 'Crecimiento ingresos' : 'Revenue growth'}
                value={controls.revenueGrowth}
                min={-0.1}
                max={0.4}
                step={0.005}
                formatter={(v) => formatPct(v)}
                icon={TrendingUp}
                onChange={(v) => setControls((c) => ({ ...c, revenueGrowth: v }))}
              />
              <SliderControl
                label={isEs ? 'Costos variables' : 'Variable costs'}
                value={controls.variableCostRate}
                min={0.2}
                max={0.85}
                step={0.01}
                formatter={(v) => formatPct(v)}
                icon={Percent}
                onChange={(v) => setControls((c) => ({ ...c, variableCostRate: v }))}
              />
            </div>

            <div className="mt-5 pt-5 border-t border-[rgb(var(--color-gold-500-rgb)_/_0.16)] flex items-center justify-between gap-3 text-xs text-n-600">
              <span>
                {esc.baseRevenue}:{' '}
                <span className="text-n-700 tabular-nums">
                  {formatCopShort(controls.baseRevenue)} COP
                </span>
              </span>
              <span className="text-n-600">{esc.assumptions}</span>
            </div>
          </EliteCard>
        </motion.div>

        {/* 3 escenarios side-by-side */}
        <motion.div
          {...fade(4)}
          className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-10"
        >
          {outputs.map((out) => (
            <ScenarioColumn
              key={out.scenario.key}
              output={out}
              isEs={isEs}
              cumulativeLabel={esc.cumulativeLabel}
            />
          ))}
        </motion.div>

        {/* Gráfico combinado */}
        <motion.div {...fade(5)} className="mb-12">
          <EliteCard variant="glass" padding="lg">
            <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
              <div>
                <span className="uppercase tracking-eyebrow text-xs font-medium text-gold-700">
                  {isEs ? 'Proyección combinada' : 'Combined projection'}
                </span>
                <h3 className="font-serif-elite text-xl leading-tight text-n-1000 mt-0.5">
                  {isEs ? 'Ingresos 5 años bajo cada escenario' : '5-year revenue under each scenario'}
                </h3>
              </div>
              <div className="flex items-center gap-4 text-xs">
                {SCENARIOS.map((s) => (
                  <span key={s.key} className="inline-flex items-center gap-1.5 text-n-700">
                    <span
                      aria-hidden="true"
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ backgroundColor: s.dotColor }}
                    />
                    {isEs ? s.label : s.labelEn}
                  </span>
                ))}
              </div>
            </div>
            <CombinedChart outputs={outputs} isEs={isEs} />
          </EliteCard>
        </motion.div>

        {/* CTA */}
        <motion.div {...fade(6)}>
          <div className="relative overflow-hidden rounded-[16px] glass-elite-elevated border-elite-gold p-6 md:p-8">
            <div
              aria-hidden="true"
              className="absolute -top-20 -right-20 w-[260px] h-[260px] rounded-full blur-[90px] opacity-40"
              style={{
                background:
                  'radial-gradient(circle, rgb(var(--color-gold-500-rgb) / 0.35) 0%, rgb(var(--color-gold-500-rgb) / 0) 70%)',
              }}
            />
            <div className="relative z-[1] flex flex-col md:flex-row md:items-center gap-6 md:gap-8">
              <div className="flex items-start gap-3 md:max-w-md">
                <span
                  aria-hidden="true"
                  className="shrink-0 inline-flex h-10 w-10 items-center justify-center rounded-md bg-[rgb(var(--color-gold-500-rgb)_/_0.14)] text-gold-600"
                >
                  <MessageSquare className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <div className="flex-1">
                  <div className="uppercase tracking-eyebrow text-xs font-medium text-gold-700 mb-1 inline-flex items-center gap-1.5">
                    <Sparkles className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                    {isEs ? 'Simulación personalizada' : 'Custom simulation'}
                  </div>
                  <h3 className="font-serif-elite text-xl leading-tight text-n-1000 mb-1.5">
                    {isEs
                      ? 'Simular escenario personalizado'
                      : 'Simulate a custom scenario'}
                  </h3>
                  <p className="text-sm leading-relaxed text-n-700">
                    {isEs
                      ? 'Describa un evento específico (ej. entrada de un competidor, cambio regulatorio, nueva línea) y simulamos su impacto en las tres sendas.'
                      : 'Describe a specific event (e.g. new competitor entry, regulatory change, new line) and we simulate its impact on the three paths.'}
                  </p>
                </div>
              </div>

              <EliteButton
                type="button"
                variant="primary"
                size="lg"
                onClick={handleLaunchChat}
                rightIcon={<ArrowRight className="h-4 w-4" strokeWidth={2} />}
                glow
                className="md:ml-auto shrink-0"
              >
                {isEs ? 'Diseñar escenario en chat' : 'Design scenario in chat'}
              </EliteButton>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

// ─── Slider control ──────────────────────────────────────────────────────────

interface SliderControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  formatter: (v: number) => string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  onChange: (v: number) => void;
}

function SliderControl({
  label,
  value,
  min,
  max,
  step,
  formatter,
  icon: Icon,
  onChange,
}: SliderControlProps) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="uppercase tracking-[0.14em] text-2xs font-medium text-n-600 inline-flex items-center gap-1.5">
          <Icon className="h-3 w-3 text-gold-600" strokeWidth={2} aria-hidden="true" />
          {label}
        </span>
        <span className="text-xs font-medium text-n-1000 tabular-nums">
          {formatter(value)}
        </span>
      </div>
      <div className="relative h-6 flex items-center">
        <div
          aria-hidden="true"
          className="absolute inset-x-0 h-1.5 rounded-full bg-[rgb(var(--color-gold-500-rgb)_/_0.14)]"
        />
        <div
          aria-hidden="true"
          className="absolute left-0 h-1.5 rounded-full"
          style={{
            width: `${Math.max(0, Math.min(100, pct))}%`,
            background: 'linear-gradient(90deg, var(--gold-500) 0%, var(--gold-400) 100%)',
          }}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={label}
          className={cn(
            'relative w-full h-6 appearance-none bg-transparent cursor-pointer',
            'focus-visible:outline-none',
            '[&::-webkit-slider-thumb]:appearance-none',
            '[&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4',
            '[&::-webkit-slider-thumb]:rounded-full',
            '[&::-webkit-slider-thumb]:bg-gold-300',
            '[&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-gold-500',
            '[&::-webkit-slider-thumb]:shadow-[0_0_12px_rgb(var(--color-gold-500-rgb) / 0.5)]',
            '[&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4',
            '[&::-moz-range-thumb]:rounded-full',
            '[&::-moz-range-thumb]:bg-gold-300',
            '[&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-gold-500',
          )}
        />
      </div>
    </div>
  );
}

// ─── Scenario column (3 columnas lado a lado) ────────────────────────────────

function ScenarioColumn({
  output,
  isEs,
  cumulativeLabel,
}: {
  output: ScenarioOutput;
  isEs: boolean;
  cumulativeLabel: string;
}) {
  const s = output.scenario;
  const label = isEs ? s.label : s.labelEn;
  const description = isEs ? s.description : s.descriptionEn;

  // Gradient border distinto por accent
  const gradient =
    s.accent === 'wine'
      ? 'linear-gradient(135deg, rgba(114,47,55,0.6), rgba(196,106,118,0.35) 60%, rgba(114,47,55,0.25))'
      : s.accent === 'gold'
        ? 'linear-gradient(135deg, rgb(var(--color-gold-500-rgb) / 0.6), rgba(232,180,44,0.4) 60%, rgb(var(--color-gold-500-rgb) / 0.25))'
        : 'linear-gradient(135deg, rgba(168,168,168,0.5), rgba(212,212,212,0.3) 60%, rgba(168,168,168,0.2))';

  return (
    <div
      className={cn(
        'relative rounded-xl p-5 flex flex-col gap-4',
        'bg-[rgba(10,10,10,0.55)]',
      )}
    >
      {/* Gradient border overlay (por accent) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-xl"
        style={{
          padding: '1px',
          background: gradient,
          WebkitMask:
            'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
        }}
      />

      {/* Header */}
      <div className="flex items-start justify-between gap-3 relative">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-block h-2 w-2 rounded-full shrink-0"
            style={{ backgroundColor: s.dotColor }}
          />
          <span className="uppercase tracking-eyebrow text-2xs font-medium text-n-600">
            {label}
          </span>
        </div>
      </div>

      <h3 className="font-serif-elite text-3xl leading-[1.05] text-n-800 relative">
        {label}
      </h3>
      <p className="text-xs leading-snug text-n-600 relative">{description}</p>

      {/* Metrics */}
      <div className="flex flex-col gap-2.5 relative pt-2 border-t border-[rgb(var(--color-gold-500-rgb)_/_0.14)]">
        <ScenarioMetric
          icon={Target}
          label={isEs ? 'Ingresos Año 3' : 'Year 3 revenue'}
          value={`${formatCopShort(output.year3Revenue)} COP`}
          color="text-n-800"
        />
        <ScenarioMetric
          icon={Percent}
          label={isEs ? 'Margen EBITDA' : 'EBITDA margin'}
          value={formatPct(output.ebitdaMargin, 1)}
          color={
            output.ebitdaMargin >= 0.2
              ? 'text-success-light'
              : output.ebitdaMargin >= 0.12
                ? 'text-gold-700'
                : 'text-danger-light'
          }
        />
        <ScenarioMetric
          icon={Wallet}
          label={cumulativeLabel}
          value={`${formatCopShort(output.ebitdaMenosCapex5y)} COP`}
          color={
            output.ebitdaMenosCapex5y > 0 ? 'text-success-light' : 'text-danger-light'
          }
        />
      </div>

      {/* Mini revenue bars */}
      <div className="relative pt-2 border-t border-[rgb(var(--color-gold-500-rgb)_/_0.14)]">
        <div className="text-2xs uppercase tracking-[0.14em] text-n-600 mb-2">
          {isEs ? 'Ingresos por año' : 'Revenue by year'}
        </div>
        <RevenueBars points={output.revenueByYear} color={s.lineColor} />
      </div>
    </div>
  );
}

function ScenarioMetric({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  label: string;
  value: string;
  color?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="inline-flex items-center gap-2 text-n-600">
        <Icon className="h-3.5 w-3.5 text-gold-600" strokeWidth={1.9} aria-hidden="true" />
        <span>{label}</span>
      </span>
      <span className={cn('tabular-nums font-medium', color ?? 'text-n-800')}>
        {value}
      </span>
    </div>
  );
}

// ─── Revenue bars ───────────────────────────────────────────────────────────

function RevenueBars({ points, color }: { points: number[]; color: string }) {
  const max = Math.max(...points, 1);
  return (
    <div className="flex items-end gap-1.5 h-[44px]">
      {points.map((p, i) => {
        const h = Math.max(4, (p / max) * 40);
        return (
          <div key={i} className="flex-1 flex flex-col items-center gap-1">
            <div
              aria-hidden="true"
              className="w-full rounded-t-[3px] transition-all duration-300"
              style={{
                height: `${h}px`,
                background: `linear-gradient(180deg, ${color} 0%, ${color}44 100%)`,
              }}
            />
            <span className="text-2xs text-n-600 tabular-nums">Y{i + 1}</span>
          </div>
        );
      })}
    </div>
  );
}

// ─── Combined chart (SVG inline, 3 líneas) ──────────────────────────────────

function CombinedChart({ outputs, isEs }: { outputs: ScenarioOutput[]; isEs: boolean }) {
  const width = 720;
  const height = 260;
  const padX = 48;
  const padY = 28;

  // Eje Y: usa max global
  const allValues = outputs.flatMap((o) => o.revenueByYear);
  const maxV = Math.max(...allValues, 1);
  const minV = 0;
  const yearsCount = outputs[0]?.revenueByYear.length ?? 5;

  const xStep = (width - padX * 2) / (yearsCount - 1);

  const toX = (idx: number) => padX + idx * xStep;
  const toY = (v: number) =>
    padY + (height - padY * 2) * (1 - (v - minV) / (maxV - minV));

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto min-w-[520px]"
        role="img"
        aria-label={
          isEs
            ? 'Proyección de ingresos a 5 años bajo tres escenarios'
            : '5-year revenue projection under three scenarios'
        }
      >
        {/* Grid Y horizontal */}
        {[0.25, 0.5, 0.75, 1].map((pct) => {
          const y = padY + (height - padY * 2) * (1 - pct);
          const vLabel = minV + (maxV - minV) * pct;
          return (
            <g key={pct}>
              <line
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="rgb(var(--color-gold-500-rgb) / 0.12)"
                strokeWidth={1}
                strokeDasharray="3 5"
              />
              <text
                x={padX - 6}
                y={y + 3}
                textAnchor="end"
                fill="var(--n-600)"
                fontSize={9}
                fontFamily="ui-monospace, monospace"
              >
                {formatCopShort(vLabel)}
              </text>
            </g>
          );
        })}

        {/* Eje X ticks */}
        {Array.from({ length: yearsCount }, (_, i) => {
          const x = toX(i);
          return (
            <g key={`x-${i}`}>
              <line
                x1={x}
                x2={x}
                y1={height - padY}
                y2={height - padY + 4}
                stroke="rgb(var(--color-gold-500-rgb) / 0.3)"
                strokeWidth={1}
              />
              <text
                x={x}
                y={height - padY + 16}
                textAnchor="middle"
                fill="var(--n-600)"
                fontSize={10}
                fontFamily="ui-monospace, monospace"
              >
                {isEs ? `Año ${i + 1}` : `Y${i + 1}`}
              </text>
            </g>
          );
        })}

        {/* Bottom axis */}
        <line
          x1={padX}
          x2={width - padX}
          y1={height - padY}
          y2={height - padY}
          stroke="rgb(var(--color-gold-500-rgb) / 0.3)"
          strokeWidth={1}
        />

        {/* Lines */}
        {outputs.map((o) => {
          const pts = o.revenueByYear
            .map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`)
            .join(' ');
          // Area bajo cada línea (muy sutil)
          const areaPts = `${padX},${height - padY} ${pts} ${width - padX},${height - padY}`;
          return (
            <g key={o.scenario.key}>
              <polygon
                points={areaPts}
                fill={o.scenario.lineColor}
                opacity={0.08}
              />
              <polyline
                points={pts}
                fill="none"
                stroke={o.scenario.lineColor}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Puntos */}
              {o.revenueByYear.map((v, i) => (
                <circle
                  key={`pt-${o.scenario.key}-${i}`}
                  cx={toX(i)}
                  cy={toY(v)}
                  r={3}
                  fill={o.scenario.lineColor}
                  stroke="var(--n-1000)"
                  strokeWidth={1.5}
                />
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
