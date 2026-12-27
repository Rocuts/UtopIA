'use client';

/**
 * Factibilidad: calculadora de VPN y TIR sobre los supuestos de la persona y
 * puerta de entrada al estudio completo (`feasibility_study`).
 *
 * Las métricas salen de `computeCalculator` (la función determinista del
 * proceso de factibilidad, en centavos). No hay valores de ejemplo: sin
 * inversión o con un año en blanco el resultado es N/D, y sin tasa de descuento
 * declarada lo son el VPN y todo lo que depende de ella (valoracion-09).
 */
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { FIELD } from '@/components/workspace/areas/shared/field';
import { MoneyInput } from '@/components/workspace/areas/shared/MoneyInput';
import {
  SavedProjectsTable,
  saveProject,
  useSavedProjects,
} from '@/components/workspace/areas/shared/SavedProjects';
import { AreaShell } from '@/components/workspace/layouts/AreaShell';
import { useLanguage } from '@/context/LanguageContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { formatCop, formatDecimal, formatPct, type FormatLanguage } from '@/lib/charts/format';
import { cn } from '@/lib/utils';

import { computeCalculator } from './calculator';

const MAX_YEARS = 10;

/** `2,5` → «2 años y 6 meses». */
function formatYears(value: number, language: FormatLanguage): string {
  const total = Math.round(value * 12);
  const years = Math.floor(total / 12);
  const months = total % 12;
  const [y, ys, m, ms, and] =
    language === 'es' ? ['año', 'años', 'mes', 'meses', 'y'] : ['year', 'years', 'month', 'months', 'and'];
  const parts = [
    years > 0 && `${years} ${years === 1 ? y : ys}`,
    (months > 0 || years === 0) && `${months} ${months === 1 ? m : ms}`,
  ].filter(Boolean);
  return parts.join(` ${and} `);
}

interface Measure {
  label: string;
  value: string | null;
  reading: string;
  tone?: 'ok' | 'bad';
}

export default function FactibilidadPage() {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const nd = t.elite.dataStatus.notAvailable;
  const copy = t.elite.areas.futuro.submodules.factibilidad;
  const { setActiveCaseType } = useWorkspace();
  const saved = useSavedProjects();
  const id = useId();

  const [investment, setInvestment] = useState<number | null>(null);
  // Tasa de descuento: supuesto que declara la persona (WACC o tasa mínima de
  // retorno), sin valor por defecto (valoracion-07/09).
  const [discountRate, setDiscountRate] = useState<number | null>(null);
  const [taxRate, setTaxRate] = useState<number>(0.35); // Art. 240 E.T.
  const [cashflows, setCashflows] = useState<(number | null)[]>(() => Array(5).fill(null));
  const [name, setName] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const years = cashflows.length;

  // Ajuste por impuestos (simplificación): los flujos positivos se multiplican
  // por (1 − t) y los negativos quedan sin escudo fiscal (Art. 147 E.T. no
  // modelado). El estudio completo analiza la depreciación.
  const calc = computeCalculator({
    investmentCop: investment ?? 0,
    cashflowsCop: cashflows.map((cf) => cf ?? 0),
    taxRate,
    discountRatePercent: discountRate === null ? null : discountRate * 100,
  });

  const blankYears = cashflows.flatMap((cf, i) => (cf === null ? [i + 1] : []));
  const complete = investment !== null && blankYears.length === 0;
  const missing = [
    investment === null && (es ? 'la inversión inicial' : 'the initial investment'),
    blankYears.length > 0 &&
      (blankYears.length === years
        ? es ? 'el flujo de cada año' : 'the cash flow for each year'
        : blankYears.length === 1
        ? es ? `el flujo del año ${blankYears[0]}` : `the cash flow for year ${blankYears[0]}`
        : es ? `los flujos de los años ${blankYears.join(', ')}` : `the cash flows for years ${blankYears.join(', ')}`),
  ].filter(Boolean);
  const status = !complete
    ? `${es ? 'Falta escribir' : 'Still to enter:'} ${missing.join(es ? ' y ' : ' and ')}.`
    : calc.unavailable
      ? `${es ? 'No se puede calcular:' : 'Cannot be computed:'} ${calc.unavailable.map((r) => r[language]).join('; ')}.`
      : discountRate === null
        ? es
          ? 'Declare la tasa de descuento para obtener el VPN y las medidas que dependen de ella.'
          : 'Enter the discount rate to get the NPV and the measures that depend on it.'
        : null;

  const shown = complete && !calc.unavailable;
  const needsRate = es ? 'Requiere la tasa de descuento.' : 'Requires the discount rate.';
  const { npv, irr, mirr, payback, discountedPayback, pi } = calc;
  const measures: Measure[] = [
    {
      label: es ? 'Valor presente neto (VPN)' : 'Net present value (NPV)',
      value: npv === null ? null : formatCop(npv, language),
      reading:
        npv === null
          ? needsRate
          : npv > 0
            ? es ? 'El proyecto crea valor.' : 'The project creates value.'
            : es ? 'El proyecto no crea valor.' : 'The project does not create value.',
      tone: npv === null ? undefined : npv > 0 ? 'ok' : 'bad',
    },
    {
      label: es ? 'Tasa interna de retorno (TIR)' : 'Internal rate of return (IRR)',
      value: irr === null ? null : formatPct(irr, 2, language),
      reading:
        irr === null
          ? calc.irrNote?.[language] ?? (es ? 'No existe para estos flujos.' : 'Does not exist for these cash flows.')
          : discountRate === null
            ? es ? 'Sin tasa de descuento para comparar.' : 'No discount rate to compare against.'
            : irr >= discountRate
              ? es ? `Alcanza la tasa declarada de ${formatPct(discountRate, 2)}.` : `Meets the declared rate of ${formatPct(discountRate, 2, 'en')}.`
              : es ? `Por debajo de la tasa declarada de ${formatPct(discountRate, 2)}.` : `Below the declared rate of ${formatPct(discountRate, 2, 'en')}.`,
      tone: irr === null || discountRate === null ? undefined : irr >= discountRate ? 'ok' : 'bad',
    },
    {
      label: es ? 'TIR modificada (TIRM)' : 'Modified IRR (MIRR)',
      value: mirr === null ? null : formatPct(mirr, 2, language),
      reading:
        mirr === null && discountRate === null
          ? needsRate
          : es ? 'Reinvierte los flujos a la tasa declarada.' : 'Reinvests cash flows at the declared rate.',
    },
    {
      label: es ? 'Recuperación de la inversión' : 'Payback',
      value: payback === null ? null : formatYears(payback, language),
      reading:
        payback === null
          ? es ? 'No se recupera en el horizonte.' : 'Not recovered within the horizon.'
          : es ? 'Sin descontar los flujos.' : 'Undiscounted cash flows.',
    },
    {
      label: es ? 'Recuperación descontada' : 'Discounted payback',
      value: discountedPayback === null ? null : formatYears(discountedPayback, language),
      reading:
        discountRate === null
          ? needsRate
          : discountedPayback === null
            ? es ? 'No se recupera en el horizonte.' : 'Not recovered within the horizon.'
            : es ? 'Con los flujos traídos a hoy.' : 'With cash flows in present value.',
    },
    {
      label: es ? 'Índice de rentabilidad' : 'Profitability index',
      value: pi === null ? null : formatDecimal(pi, 2, language),
      reading: pi === null ? needsRate : es ? 'Mayor que 1 crea valor.' : 'Above 1 creates value.',
      tone: pi === null ? undefined : pi >= 1 ? 'ok' : 'bad',
    },
  ];

  const handleSave = () => {
    if (investment === null || blankYears.length > 0) return;
    const today = new Date();
    saveProject({
      id: `scn-${today.getTime()}`,
      label:
        name.trim() ||
        (es ? `Proyecto del ${today.toLocaleDateString('es-CO')}` : `Project of ${today.toLocaleDateString('en-US')}`),
      savedAt: today.toISOString(),
      investment,
      discountRate,
      taxRate,
      cashflows: cashflows.map((cf) => cf ?? 0),
      npv,
      irr,
      payback,
      pi,
    });
    setName('');
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  return (
    <AreaShell areaAccent="futuro">
      <SectionHeader titleAs="h1" title={copy.title} subtitle={copy.description} />

      <div className="mt-8 grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <form onSubmit={(e) => e.preventDefault()} className="min-w-0">
          <fieldset>
            <legend className="font-heading text-xl text-n-1000">
              {es ? 'Inversión y tasas' : 'Investment and rates'}
            </legend>
            <div className="mt-4 grid gap-x-6 gap-y-5 sm:grid-cols-3">
              <Field id={`${id}-investment`} label={es ? 'Inversión inicial, en pesos' : 'Initial investment, in COP'}>
                <MoneyInput id={`${id}-investment`} value={investment} onChange={setInvestment} />
              </Field>
              <Field
                id={`${id}-discount`}
                label={es ? 'Tasa de descuento, %' : 'Discount rate, %'}
                help={es ? 'Su WACC o la tasa mínima que exige.' : 'Your WACC or hurdle rate.'}
              >
                <PercentInput id={`${id}-discount`} value={discountRate} onChange={setDiscountRate} step={0.25} max={60} />
              </Field>
              <Field
                id={`${id}-tax`}
                label={es ? 'Impuesto de renta, %' : 'Income tax, %'}
                help={es ? 'Tarifa general: 35 (Art. 240 E.T.).' : 'General rate: 35 (Art. 240 E.T.).'}
              >
                <PercentInput id={`${id}-tax`} value={taxRate} onChange={(v) => setTaxRate(v ?? 0)} step={1} max={50} />
              </Field>
            </div>
          </fieldset>

          <fieldset className="mt-10 min-w-0">
            <legend className="font-heading text-xl text-n-1000">
              {es ? 'Flujo de caja por año' : 'Cash flow by year'}
            </legend>
            <p className="mt-1 max-w-2xl text-sm leading-normal text-n-700">
              {es
                ? 'Escriba los flujos antes de impuestos; los negativos, con signo menos. El impuesto se resta sólo de los positivos: las pérdidas se compensan con rentas futuras (Art. 147 E.T.) y esta calculadora no lo modela.'
                : 'Enter cash flows before taxes; negative ones with a minus sign. Tax is only taken from positive flows: losses offset future income (Art. 147 E.T.) and this calculator does not model that.'}
            </p>
            <table className="tabla mt-3">
              <thead>
                <tr>
                  <th scope="col">{es ? 'Año' : 'Year'}</th>
                  <th scope="col" className="cifra">{es ? 'Antes de impuestos' : 'Before taxes'}</th>
                  <th scope="col" className="cifra">{es ? 'Después de impuestos' : 'After taxes'}</th>
                </tr>
              </thead>
              <tbody>
                {cashflows.map((cf, i) => (
                  <tr key={i} className="*:align-middle!">
                    <th scope="row">{i + 1}</th>
                    <td className="cifra">
                      <MoneyInput
                        aria-label={es ? `Flujo del año ${i + 1} antes de impuestos` : `Year ${i + 1} cash flow before taxes`}
                        value={cf}
                        onChange={(v) => setCashflows((prev) => prev.map((old, j) => (j === i ? v : old)))}
                        className="w-full max-w-56"
                      />
                    </td>
                    <td className={cn('cifra', cf === null ? 'text-n-600' : 'text-n-1000')}>
                      {cf === null ? nd : formatCop(calc.effectiveCashflowsCop[i], language)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="max-md:h-10"
                disabled={years >= MAX_YEARS}
                onClick={() => setCashflows((prev) => [...prev, null])}
              >
                {es ? 'Agregar año' : 'Add year'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="max-md:h-10"
                disabled={years <= 1}
                onClick={() => setCashflows((prev) => prev.slice(0, -1))}
              >
                {es ? 'Quitar último año' : 'Remove last year'}
              </Button>
            </div>
          </fieldset>
        </form>

        <section aria-labelledby={`${id}-result`} className="min-w-0 self-start lg:sticky lg:top-8">
          <h2 id={`${id}-result`} className="font-heading text-xl text-n-1000">{es ? 'Resultado' : 'Result'}</h2>
          <p role="status" className="mt-1 text-sm leading-normal text-n-700">
            {status ?? (es ? 'Calculado con sus supuestos.' : 'Computed with your assumptions.')}
          </p>
          <table className="tabla mt-3">
            <thead className="sr-only">
              <tr>
                <th scope="col">{es ? 'Medida' : 'Measure'}</th>
                <th scope="col">{es ? 'Resultado' : 'Result'}</th>
              </tr>
            </thead>
            <tbody>
              {measures.map((m) => (
                <tr key={m.label}>
                  <th scope="row">
                    {m.label}
                    {shown && <span className="mt-0.5 block text-n-700 first-letter:uppercase">{m.reading}</span>}
                  </th>
                  <td
                    className={cn(
                      'cifra font-semibold',
                      !shown || m.value === null
                        ? 'font-normal! text-n-600'
                        : m.tone === 'ok'
                          ? 'text-success'
                          : m.tone === 'bad'
                            ? 'text-danger'
                            : 'text-n-1000',
                    )}
                  >
                    {shown ? (m.value ?? nd) : nd}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-6 flex flex-col gap-1.5">
            <label htmlFor={`${id}-name`} className="text-sm font-medium text-n-1000">
              {es ? 'Nombre del proyecto (opcional)' : 'Project name (optional)'}
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                id={`${id}-name`}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={cn(FIELD, 'min-w-0 sm:flex-1')}
              />
              <Button type="button" variant="secondary" disabled={!complete} onClick={handleSave}>
                {es ? 'Guardar' : 'Save'}
              </Button>
            </div>
            <p role="status" className="min-h-5 text-sm text-n-700">
              {savedNotice && (es ? 'Proyecto guardado en este navegador.' : 'Project saved in this browser.')}
            </p>
          </div>
        </section>
      </div>

      {saved.length > 0 && (
        <section aria-labelledby={`${id}-saved`} className="mt-12">
          <h2 id={`${id}-saved`} className="mb-3 font-heading text-xl text-n-1000">
            {es ? 'Proyectos guardados' : 'Saved projects'}
          </h2>
          <SavedProjectsTable projects={saved} language={language} />
        </section>
      )}

      <section aria-labelledby={`${id}-study`} className="mt-14 max-w-3xl">
        <h2 id={`${id}-study`} className="font-heading text-xl text-n-1000">
          {es ? 'Estudio de factibilidad completo' : 'Full feasibility study'}
        </h2>
        <p className="mt-1 text-md leading-normal text-n-700">
          {es
            ? 'Siete análisis con metodología DNP: mercado, técnico, legal, financiero, ambiental, organizacional y riesgos. Tiene en cuenta la Ley 2069 de 2020 y los incentivos ZOMAC y de zona franca. Necesita el sector y la descripción del proyecto, o un documento.'
            : 'Seven analyses under the DNP methodology: market, technical, legal, financial, environmental, organizational and risk. It considers Law 2069 of 2020 and the ZOMAC and free-zone incentives. It needs the sector and a project description, or a document.'}
        </p>
        <Button type="button" className="mt-4" onClick={() => setActiveCaseType('feasibility_study')}>
          {es ? 'Preparar estudio' : 'Prepare study'}
        </Button>
      </section>
    </AreaShell>
  );
}

function Field({ id, label, help, children }: { id: string; label: string; help?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-n-1000">{label}</label>
      {children}
      {help && <p id={`${id}-help`} className="text-sm text-n-700">{help}</p>}
    </div>
  );
}

/** Porcentaje como fracción (0,35 = 35 %); vacío es `null`. */
function PercentInput({
  id,
  value,
  onChange,
  step,
  max,
}: {
  id: string;
  value: number | null;
  onChange: (next: number | null) => void;
  step: number;
  max: number;
}) {
  return (
    <input
      id={id}
      type="number"
      inputMode="decimal"
      value={value === null ? '' : +(value * 100).toFixed(2)}
      onChange={(e) => {
        const text = e.target.value.trim();
        const n = Number(text);
        if (text === '') onChange(null);
        else if (Number.isFinite(n)) onChange(n / 100);
      }}
      min={0}
      max={max}
      step={step}
      aria-describedby={`${id}-help`}
      className={cn(FIELD, 'text-right tabular-nums')}
    />
  );
}
