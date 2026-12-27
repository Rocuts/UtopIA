'use client';

/**
 * Indicadores (/workspace/comando): un informe con una tabla por tema, el
 * puente de resultados y las proyecciones de caja.
 *
 * Sin balance no hay informe: se dice qué falta. El ejemplo se abre a pedido,
 * con su aviso siempre a la vista, y sale de un balance ficticio que pasa por el
 * mismo cálculo; nunca rellena huecos de un informe real (ratios-kpis-06).
 */

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import {
  PnLWaterfall,
  RunwayProjection,
  type PnLWaterfallData,
  type RunwayMonth,
} from '@/components/charts';
import { buildPnlWaterfallSteps, signedStep } from '@/components/charts/PnLWaterfall';
import { runwayProjectionTexts } from '@/components/charts/RunwayProjection';
import { Button } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLanguage } from '@/context/LanguageContext';
import { formatBigCop, formatCop, formatPct } from '@/lib/charts/format';
import type { EscudoBarSeries } from '@/lib/pillars/escudo-bars';
import type { FuturoBarSeries } from '@/lib/pillars/futuro-bars';
import type { MonteCarloResult, PillarsResult } from '@/lib/pillars/types';
import type { ValorBarSeries } from '@/lib/pillars/valor-bars';
import type { PreprocessedBalance } from '@/lib/preprocessing/trial-balance';
import { cn } from '@/lib/utils';

import { CashProjection } from './CashProjection';
import { INDICATOR_COPY } from './indicator-copy';
import { buildIndicatorTopics, type Lang, type TopicKey } from './indicator-rows';
import { IndicatorTable, STATUS_INK, STATUS_WORD } from './IndicatorTable';
import { MonteCarloHistogram } from './MonteCarloHistogram';

export interface IndicatorReportData {
  pillars: PillarsResult;
  /** Los mismos indicadores sobre el periodo anterior, para comparar. */
  previousPillars?: PillarsResult;
  pnlBridge?: PnLWaterfallData;
  runway?: RunwayMonth[];
  /** Cuenta que explica el descuadre del balance, si la revisión la encontró. */
  gapAttribution?: { accountCode: string; accountName: string; amountCop: number };
  valorTrend?: ValorBarSeries[];
  escudoTrend?: EscudoBarSeries[];
  futuroTrend?: FuturoBarSeries[];
  balance?: PreprocessedBalance;
  monteCarlo?: MonteCarloResult;
}

export type PillarsCommandCenterProps =
  | ({ demo: false } & IndicatorReportData)
  | {
      demo: true;
      /** Informe calculado sobre el balance ficticio. */
      example: IndicatorReportData;
      /** La lectura falló: no se puede afirmar que falten saldos. */
      loadFailed?: boolean;
    };

const PAGE = 'mx-auto max-w-[1240px] px-5 pt-8 pb-20 md:px-9';
const FOCUS_LINK =
  'rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500';
const OPENING_BALANCES = '/workspace/contabilidad/apertura';

const TOPICS: { key: TopicKey; es: string; en: string; href: string; hrefEs: string; hrefEn: string }[] = [
  {
    key: 'liquidez',
    es: 'Liquidez',
    en: 'Liquidity',
    href: '/workspace/escudo/supervivencia',
    hrefEs: 'Caja y contingencias',
    hrefEn: 'Cash and contingencies',
  },
  {
    key: 'rentabilidad',
    es: 'Rentabilidad',
    en: 'Profitability',
    href: '/workspace/valor',
    hrefEs: 'Valoración',
    hrefEn: 'Valuation',
  },
  {
    key: 'impuestos',
    es: 'Impuestos',
    en: 'Taxes',
    href: '/workspace/escudo',
    hrefEs: 'Impuestos',
    hrefEn: 'Taxes',
  },
  {
    key: 'calidad',
    es: 'Calidad de la información',
    en: 'Data quality',
    href: '/workspace/verdad',
    hrefEs: 'Auditoría',
    hrefEn: 'Audit',
  },
  {
    key: 'proyeccion',
    es: 'Proyección',
    en: 'Projection',
    href: '/workspace/futuro',
    hrefEs: 'Proyecciones',
    hrefEn: 'Projections',
  },
];

export function PillarsCommandCenter(props: PillarsCommandCenterProps) {
  const [showExample, setShowExample] = useState(false);
  const { language } = useLanguage();

  if (!props.demo) {
    return (
      <div className={PAGE}>
        <Report data={props} language={language} />
      </div>
    );
  }

  if (!showExample) {
    return (
      <div className={PAGE}>
        <NoData language={language} failed={props.loadFailed} onShowExample={() => setShowExample(true)} />
      </div>
    );
  }

  const es = language === 'es';
  return (
    <>
      <div className="sticky top-0 z-10 bg-notice text-n-1000">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-2.5 md:px-9">
          <p role="status" className="text-sm">
            <strong className="font-semibold">{es ? 'Datos de ejemplo.' : 'Sample data.'}</strong>{' '}
            {es ? 'Estas cifras no son de su empresa.' : 'These figures are not your company’s.'}
          </p>
          <Button variant="secondary" size="sm" className="max-md:h-10" onClick={() => setShowExample(false)}>
            {es ? 'Cerrar el ejemplo' : 'Close the sample'}
          </Button>
        </div>
      </div>
      <div className={PAGE}>
        <Report data={props.example} language={language} example />
      </div>
    </>
  );
}

function NoData({
  language,
  failed,
  onShowExample,
}: {
  language: Lang;
  failed?: boolean;
  onShowExample: () => void;
}) {
  const router = useRouter();
  const es = language === 'es';
  const text = failed
    ? {
        title: es ? 'No se pudieron leer los saldos' : 'The balances could not be read',
        body: es
          ? 'Los indicadores salen de los saldos registrados en Contabilidad y esta vez no hubo respuesta. Vuelva a intentarlo; si sigue igual, espere unos minutos.'
          : 'Indicators come from the balances recorded in Accounting, and this time there was no response. Try again; if it persists, wait a few minutes.',
      }
    : {
        title: es ? 'Aún no hay saldos para calcular' : 'There are no balances to calculate from yet',
        body: es
          ? 'Los indicadores salen de los saldos del último periodo abierto en Contabilidad. Cargue los saldos iniciales y esta pantalla se llena sola; con un periodo anterior también podrá comparar.'
          : 'Indicators come from the balances of the latest open period in Accounting. Load the opening balances and this screen fills in; with a prior period you can also compare.',
      };

  return (
    <>
      <SectionHeader
        titleAs="h1"
        title={es ? 'Indicadores' : 'Indicators'}
        subtitle={
          es
            ? 'Liquidez, rentabilidad, impuestos, calidad de la información y proyección de caja de su empresa.'
            : 'Your company’s liquidity, profitability, taxes, data quality and cash projection.'
        }
      />
      <section className="mt-10 max-w-2xl border-t border-n-900 pt-6">
        <h2 className="font-heading text-xl text-n-1000">{text.title}</h2>
        <p className="mt-2 text-md leading-body text-n-700">{text.body}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {failed ? (
            <Button onClick={() => router.refresh()}>{es ? 'Volver a intentar' : 'Try again'}</Button>
          ) : (
            <Link
              href={OPENING_BALANCES}
              className="inline-flex h-10 items-center rounded-md bg-n-900 px-4 text-sm font-semibold text-n-0 transition-colors hover:bg-n-1000 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 focus-visible:ring-offset-2 focus-visible:ring-offset-n-0"
            >
              {es ? 'Cargar saldos iniciales' : 'Load opening balances'}
            </Link>
          )}
          <Button variant="secondary" onClick={onShowExample}>
            {es ? 'Ver un ejemplo' : 'See a sample'}
          </Button>
        </div>
      </section>
    </>
  );
}

function Section({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="font-heading text-xl text-n-1000">{title}</h2>
        {action}
      </div>
      {description && <p className="mb-4 max-w-3xl text-sm text-n-700">{description}</p>}
      {children}
    </section>
  );
}

function Report({ data, language, example = false }: { data: IndicatorReportData; language: Lang; example?: boolean }) {
  const es = language === 'es';
  const { pillars, pnlBridge, runway = [], valorTrend = [], escudoTrend = [], futuroTrend = [], balance, monteCarlo } =
    data;

  const label = (period: string) => (example ? `${period} (${es ? 'ejemplo' : 'sample'})` : period);
  const previousPeriod = balance?.comparative?.period ?? null;
  const period = balance ? label(balance.primary.period) : es ? 'Actual' : 'Current';
  const previous = previousPeriod && label(previousPeriod);

  const topics = buildIndicatorTopics(data, language);
  const rows = Object.values(topics).flat();
  const measured = rows.filter((r) => r.value !== null).length;
  const toReview = rows.filter((r) => r.status === 'warning' || r.status === 'critical').length;

  return (
    <>
      <SectionHeader
        titleAs="h1"
        title={es ? 'Indicadores' : 'Indicators'}
        subtitle={
          es
            ? `Cifras de ${period}${previous ? ` frente a ${previous}` : ', sin periodo anterior para comparar'}. ${measured} de ${rows.length} indicadores tienen dato y ${toReview === 1 ? '1 necesita' : `${toReview} necesitan`} revisión.`
            : `Figures for ${period}${previous ? ` against ${previous}` : ', with no prior period to compare'}. ${measured} of ${rows.length} indicators have data and ${toReview === 1 ? '1 needs' : `${toReview} need`} review.`
        }
      />

      <div className="mt-10 flex flex-col gap-14">
        <Findings data={data} language={language} />

        {TOPICS.map((topic) => {
          const topicRows = topics[topic.key];
          // Si a todo el tema le falta lo mismo, se dice una vez y no en cada renglón.
          const shared =
            topicRows.every((r) => r.value === null) && new Set(topicRows.map((r) => r.detail)).size === 1
              ? topicRows[0].detail
              : null;
          return (
            <Section
              key={topic.key}
              title={topic[language]}
              description={shared && `${es ? 'Sin dato por ahora.' : 'No data for now.'} ${shared}`}
              action={
                <Link
                  href={topic.href}
                  className={cn(FOCUS_LINK, 'text-sm text-n-700 underline underline-offset-4 hover:text-n-1000')}
                >
                  {es ? `Ir a ${topic.hrefEs}` : `Go to ${topic.hrefEn}`}
                </Link>
              }
            >
              <IndicatorTable
                caption={topic[language]}
                rows={
                  shared ? topicRows.map((r) => ({ ...r, detail: INDICATOR_COPY[language][r.key][1] })) : topicRows
                }
                language={language}
                period={period}
                previousPeriod={previous}
              />
            </Section>
          );
        })}

        <p className="-mt-6 max-w-3xl text-sm text-n-700">
          {es
            ? 'Las referencias son guías generales de 1+1. No son límites legales ni promedios de su sector.'
            : 'The references are general 1+1 guides. They are not legal limits or averages for your industry.'}
        </p>

        {pnlBridge && <Bridge data={pnlBridge} language={language} period={period} />}

        <Section
          title={es ? 'Proyección de caja' : 'Cash projection'}
          description={
            es
              ? 'Parte del efectivo del periodo y repite sus ingresos y egresos mensuales. Son escenarios, no pronósticos.'
              : 'It starts from the cash of the period and repeats its monthly revenue and outflows. These are scenarios, not forecasts.'
          }
        >
          <div className="flex flex-col gap-14">
            <Runway months={runway} language={language} />
            {runway.length > 0 && (
              <CashProjection
                series={futuroTrend}
                language={language}
                balance={balance}
                // Lo que se pruebe en el ejemplo no debe quedar en la proyección de la empresa.
                workspaceId={example ? 'ejemplo' : undefined}
              />
            )}
            {monteCarlo && <MonteCarloHistogram result={monteCarlo} language={language} />}
          </div>
        </Section>

        <Bases valorTrend={valorTrend} escudoTrend={escudoTrend} language={language} label={label} />
        <Scores pillars={pillars} language={language} />
      </div>
    </>
  );
}

/** Lo que el cálculo pide mirar antes de usar las cifras. */
function Findings({ data, language }: { data: IndicatorReportData; language: Lang }) {
  const es = language === 'es';
  const { pillars, gapAttribution } = data;
  const cost = pillars.valor.presumedCostWarning;
  const alerts = [pillars.escudo, pillars.valor, pillars.verdad, pillars.futuro]
    .flatMap((p) => p.alerts)
    .sort((a, b) => Number(b.severity === 'danger') - Number(a.severity === 'danger'));

  if (alerts.length === 0 && !cost && !gapAttribution) return null;

  return (
    <Section title={es ? 'Por revisar' : 'To review'}>
      <ul className="divide-y divide-n-200 border-y border-n-200">
        {gapAttribution && (
          <Finding
            severe
            language={language}
            title={es ? 'Una cuenta explica el descuadre del balance' : 'One account explains the balance gap'}
          >
            {gapAttribution.accountCode} {gapAttribution.accountName}, {formatCop(gapAttribution.amountCop, language)}
          </Finding>
        )}
        {alerts.map((a) => (
          <Finding
            key={a.code}
            severe={a.severity === 'danger'}
            language={language}
            title={es ? a.titleEs : a.titleEn}
          >
            {es ? a.messageEs : a.messageEn}
          </Finding>
        ))}
        {cost && (
          <Finding language={language} title={cost.calloutTitle}>
            {cost.calloutBody}
            <dl className="mt-3 grid max-w-xl grid-cols-[1fr_auto] gap-x-6 gap-y-1">
              {(
                [
                  [es ? 'Margen bruto observado' : 'Observed gross margin', formatPct(cost.observedGrossMargin, 1, language)],
                  [es ? 'Costo de ventas registrado' : 'Recorded cost of sales', formatCop(cost.reportedCogsCop, language)],
                  [es ? 'Costo de ventas estimado' : 'Estimated cost of sales', formatCop(cost.presumedCogsCop, language)],
                  [es ? 'Inventario al cierre' : 'Closing inventory', formatCop(cost.inventoryCop, language)],
                ] as const
              ).map(([name, value]) => (
                <div key={name} className="contents">
                  <dt>{name}</dt>
                  <dd className="text-right tabular-nums text-n-1000">{value}</dd>
                </div>
              ))}
            </dl>
          </Finding>
        )}
      </ul>
    </Section>
  );
}

function Finding({
  title,
  severe = false,
  language,
  children,
}: {
  title: string;
  severe?: boolean;
  language: Lang;
  children: ReactNode;
}) {
  return (
    <li className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[6rem_1fr]">
      <span className={cn('text-sm', severe ? STATUS_INK.critical : STATUS_INK.warning)}>
        {STATUS_WORD[language][severe ? 'critical' : 'warning']}
      </span>
      <div className="max-w-3xl text-sm text-n-700">
        <p className="font-semibold text-n-1000">{title}</p>
        <div className="mt-0.5">{children}</div>
      </div>
    </li>
  );
}

function Bridge({ data, language, period }: { data: PnLWaterfallData; language: Lang; period: string }) {
  const es = language === 'es';
  const steps = buildPnlWaterfallSteps(data, language);
  return (
    <Section
      title={es ? 'De los ingresos a la utilidad' : 'From revenue to net income'}
      description={
        es ? 'Cuánto quita o suma cada renglón hasta llegar a la utilidad neta.' : 'What each line takes away or adds on the way to net income.'
      }
    >
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">{es ? 'Concepto' : 'Item'}</th>
              <th scope="col" className="cifra max-sm:pr-0!">
                {period}
              </th>
              <th scope="col" className="cifra hidden sm:table-cell">
                {es ? '% de ingresos' : '% of revenue'}
              </th>
            </tr>
          </thead>
          <tbody>
            {steps.map((step, i) => (
              <tr key={step.label} className={i === steps.length - 1 ? 'total' : undefined}>
                <th scope="row">{step.label}</th>
                <td className="cifra max-sm:pr-0!">{formatCop(signedStep(step), language)}</td>
                <td className="cifra hidden sm:table-cell">
                  {data.ingresos > 0 ? formatPct(signedStep(step) / data.ingresos, 1, language) : es ? 'N/D' : 'N/A'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <PnLWaterfall data={data} language={language} />
      </div>
    </Section>
  );
}

/** Meses que se leen en la tabla, contados desde el inicio de la serie. */
const RUNWAY_CUTS = [0, 6, 12, 24, 35];

function Runway({ months, language }: { months: RunwayMonth[]; language: Lang }) {
  const es = language === 'es';
  const { series, scenarios } = runwayProjectionTexts(language);
  const cuts = RUNWAY_CUTS.flatMap((i) => (months[i] ? [{ ...months[i], index: i }] : []));
  return (
    <div className="flex flex-col gap-6">
      <RunwayProjection months={months} language={language} />
      {cuts.length > 0 && (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-12">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">{es ? 'Mes' : 'Month'}</th>
                <th scope="col" className="cifra">
                  {series.base}
                </th>
                <th scope="col" className="cifra">
                  {series.conservador}
                </th>
                <th scope="col" className="cifra">
                  {series.agresivo}
                </th>
              </tr>
            </thead>
            <tbody>
              {cuts.map((m) => (
                <tr key={m.index}>
                  <th scope="row">{m.month}</th>
                  <td className="cifra">{formatBigCop(m.base, language)}</td>
                  <td className="cifra">{formatBigCop(m.conservador, language)}</td>
                  <td className="cifra">{formatBigCop(m.agresivo, language)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="flex flex-col gap-2 text-sm text-n-700">
            {scenarios.map((s) => (
              <div key={s.name}>
                <dt className="inline font-semibold text-n-1000">{s.name}:</dt> <dd className="inline">{s.label}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

/** Saldos de los que salen los indicadores, por periodo. */
function Bases({
  valorTrend,
  escudoTrend,
  language,
  label,
}: {
  valorTrend: ValorBarSeries[];
  escudoTrend: EscudoBarSeries[];
  language: Lang;
  label: (period: string) => string;
}) {
  const es = language === 'es';
  // Sólo periodos registrados: los puntos interpolados no son saldos.
  const periods = escudoTrend.filter((p) => !p.isInterpolated).slice(-6);
  if (periods.length === 0) return null;
  const income = new Map(valorTrend.filter((p) => !p.isInterpolated).map((p) => [p.period, p.ingresos]));
  const lines: [string, (p: EscudoBarSeries) => number | undefined][] = [
    [es ? 'Ingresos netos de devoluciones' : 'Revenue net of returns', (p) => income.get(p.period)],
    [es ? 'Efectivo (11)' : 'Cash (11)', (p) => p.efectivo],
    [es ? 'Activo corriente' : 'Current assets', (p) => p.activoCorriente],
    [es ? 'Pasivo corriente' : 'Current liabilities', (p) => p.pasivoCorriente],
  ];
  return (
    <Section title={es ? 'Saldos de base' : 'Underlying balances'}>
      <div className="overflow-x-auto" data-lenis-prevent>
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">{es ? 'Saldo' : 'Balance'}</th>
              {periods.map((p) => (
                <th key={p.period} scope="col" className="cifra">
                  {label(p.label)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map(([name, get]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {periods.map((p) => {
                  const value = get(p);
                  return (
                    <td key={p.period} className="cifra">
                      {value === undefined ? (es ? 'N/D' : 'N/A') : formatCop(value, language)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function Scores({ pillars, language }: { pillars: PillarsResult; language: Lang }) {
  const es = language === 'es';
  const nd = es ? 'N/D' : 'N/A';
  const lines = [
    [es ? 'Liquidez e impuestos' : 'Liquidity and taxes', pillars.escudo],
    [es ? 'Rentabilidad' : 'Profitability', pillars.valor],
    [es ? 'Calidad de la información' : 'Data quality', pillars.verdad],
    [es ? 'Proyección' : 'Projection', pillars.futuro],
  ] as const;
  return (
    <Section
      title={es ? 'Puntaje' : 'Score'}
      description={
        es
          ? 'Resume cada tema de 0 a 100 con sus indicadores principales. Los que están en N/D no suman ni restan.'
          : 'It sums up each topic from 0 to 100 with its main indicators. Those with no data neither add nor subtract.'
      }
    >
      <table className="tabla max-w-3xl">
        <thead>
          <tr>
            <th scope="col">{es ? 'Tema' : 'Topic'}</th>
            <th scope="col" className="cifra hidden sm:table-cell">
              {es ? 'Indicadores con dato' : 'Indicators with data'}
            </th>
            <th scope="col" className="cifra">
              {es ? 'Puntaje' : 'Score'}
            </th>
            <th scope="col" className="cifra">
              {es ? 'Estado' : 'Status'}
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map(([name, metrics]) => {
            const coverage = metrics.kpiCoverage;
            const measured = coverage?.available !== 0;
            return (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td className="cifra hidden sm:table-cell">
                  {coverage ? `${coverage.available} ${es ? 'de' : 'of'} ${coverage.total}` : ''}
                </td>
                <td className="cifra">{measured ? metrics.healthScore : nd}</td>
                <td className={cn('cifra', measured && STATUS_INK[metrics.status])}>
                  {measured && STATUS_WORD[language][metrics.status]}
                </td>
              </tr>
            );
          })}
          <tr className="total">
            <th scope="row">{es ? 'Promedio' : 'Average'}</th>
            <td className="hidden sm:table-cell" />
            <td className="cifra">{pillars.overallScore}</td>
            <td className="cifra">{STATUS_WORD[language][pillars.overallStatus]}</td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

export default PillarsCommandCenter;
