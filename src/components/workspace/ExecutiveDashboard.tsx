'use client';

/**
 * Inicio del espacio de trabajo: qué hay que hacer y cómo está el balance.
 * Todo sale de datos reales; lo que falta se dice y se enlaza a donde se carga.
 */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';
import { useAncoraView } from '@/hooks/useAncoraView';
import { getAlertFeed, type AlertFeed } from '@/lib/alerts/feed';
import { groupPending, type PendingGroupKey, type PendingItem } from '@/lib/alerts/pending';
import type { ErpConnectionLite } from '@/lib/alerts/types';
import { formatCop } from '@/lib/charts/format';
import { cn } from '@/lib/utils';
import { BalanceUnread } from './areas/shared/links';
import { loadConnections } from './erp-connections';

function readStoredConnections(): ErpConnectionLite[] {
  try {
    return loadConnections(window.localStorage).map((c) => ({
      provider: c.provider,
      status: 'connected',
      lastSync: c.lastSync ?? undefined,
      companyName: c.companyName,
    }));
  } catch {
    return [];
  }
}

const GROUP_LABEL: Record<PendingGroupKey, { es: string; en: string }> = {
  fix: { es: 'Por corregir', en: 'To fix' },
  week: { es: 'Esta semana', en: 'This week' },
  month: { es: 'En los próximos 30 días', en: 'In the next 30 days' },
  later: { es: 'Más adelante', en: 'Later' },
};
const GROUPS: readonly PendingGroupKey[] = ['fix', 'week', 'month', 'later'];

const FOCUS_LINK =
  'rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500';

function formatDates(item: PendingItem, locale: string): string {
  if (!item.from || !item.to) return '';
  const fmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const day = (iso: string) => fmt.format(new Date(`${iso}T00:00:00Z`)).replace(' de ', ' ');
  if (item.from === item.to) return day(item.from);
  // Mismo mes en español: «13 a 26 ene» en vez de repetirlo.
  if (locale === 'es-CO' && item.from.slice(0, 7) === item.to.slice(0, 7)) {
    return `${Number(item.from.slice(8))} a ${day(item.to)}`;
  }
  return `${day(item.from)} – ${day(item.to)}`;
}

function formatDays(days: number | null, es: boolean): string {
  if (days === null) return '';
  if (days < 0) return es ? 'Vencido' : 'Overdue';
  if (days === 0) return es ? 'Hoy' : 'Today';
  if (days === 1) return es ? 'Mañana' : 'Tomorrow';
  return es ? `${days} días` : `${days} days`;
}

function PendingTable({ items, es, label }: { items: PendingItem[]; es: boolean; label: string }) {
  const dated = items.some((i) => i.from);
  return (
    <section className="mt-8 first:mt-6">
      <h3 className="text-lg font-semibold text-n-1000">{label}</h3>
      <table className="tabla mt-2">
        <thead className="sr-only">
          <tr>
            {dated && <th scope="col">{es ? 'Fecha' : 'Date'}</th>}
            <th scope="col">{es ? 'Pendiente' : 'Task'}</th>
            {dated && <th scope="col">{es ? 'Faltan' : 'Time left'}</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              {dated && (
                <td className="hidden w-28 whitespace-nowrap text-n-700 sm:table-cell">
                  {formatDates(item, es ? 'es-CO' : 'en-US')}
                </td>
              )}
              <th scope="row">
                <Link
                  href={item.href}
                  className={cn('font-semibold underline-offset-4 hover:underline', FOCUS_LINK)}
                >
                  {item.title}
                </Link>
                {item.detail && <span className="mt-0.5 block text-n-700">{item.detail}</span>}
                {dated && (
                  <span className="mt-0.5 block text-n-700 sm:hidden">{formatDates(item, es ? 'es-CO' : 'en-US')}</span>
                )}
              </th>
              {dated && (
                <td
                  className={cn(
                    'cifra w-20',
                    item.days !== null && item.days <= 7 ? 'font-semibold text-danger' : 'text-n-700',
                  )}
                >
                  {formatDays(item.days, es)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function LoadingRows() {
  return (
    <div aria-hidden="true" className="mt-6 space-y-3">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="h-9 animate-pulse rounded-xs bg-n-100" />
      ))}
    </div>
  );
}

export function ExecutiveDashboard() {
  const { language } = useLanguage();
  const es = language === 'es';
  const { view, loading: loadingView, failed } = useAncoraView();
  const nit = view.meta.nit ?? undefined;

  const [feed, setFeed] = useState<AlertFeed | null>(null);
  useEffect(() => {
    if (loadingView) return;
    let cancelled = false;
    // Nunca lanza: si falla el calendario devuelve lo demás y lo indica.
    getAlertFeed({ erpConnections: readStoredConnections(), userNit: nit, maxItems: 500 }).then((f) => {
      if (!cancelled) setFeed(f);
    });
    return () => {
      cancelled = true;
    };
  }, [loadingView, nit]);

  const groups = useMemo(() => (feed ? groupPending(feed.alerts) : null), [feed]);
  const total = groups ? GROUPS.reduce((n, k) => n + groups[k].length, 0) : 0;
  const urgent = groups ? groups.fix.length + groups.week.length : 0;

  const summary = !groups
    ? es ? 'Revisando vencimientos y hallazgos.' : 'Checking due dates and findings.'
    : !feed?.calendarLoaded && urgent === 0
      ? es ? 'No hay correcciones pendientes en los informes.' : 'There are no pending corrections in the reports.'
    : total === 0
      ? es ? 'No hay vencimientos ni correcciones en los próximos 90 días.' : 'No due dates or corrections in the next 90 days.'
      : urgent === 0
        ? es ? 'Nada vence esta semana.' : 'Nothing is due this week.'
        : es
          ? `${urgent} ${urgent === 1 ? 'asunto requiere' : 'asuntos requieren'} atención esta semana.`
          : `${urgent} ${urgent === 1 ? 'item needs' : 'items need'} attention this week.`;

  const n = view.niif;
  const figures: { label: string; value: number | null; prev: number | null; total?: boolean }[] = [
    { label: es ? 'Activo' : 'Assets', value: n.activos, prev: n.activosPrev },
    { label: es ? 'Pasivo' : 'Liabilities', value: n.pasivos, prev: n.pasivosPrev },
    { label: es ? 'Patrimonio' : 'Equity', value: n.patrimonio, prev: n.patrimonioPrev },
    { label: es ? 'Ingresos' : 'Revenue', value: n.ingresos, prev: n.ingresosPrev },
    { label: es ? 'Utilidad neta' : 'Net profit', value: n.utilidadNeta, prev: n.utilidadNetaPrev },
    { label: es ? 'Efectivo' : 'Cash', value: n.efectivo, prev: n.efectivoPrev },
  ];
  const cop = (v: number | null) => (v === null ? 'N/D' : formatCop(v, language));

  return (
    <div className="mx-auto grid max-w-[1240px] gap-x-14 gap-y-12 px-5 pt-8 pb-20 md:px-9 xl:grid-cols-[minmax(0,1fr)_25rem]">
      <div>
        <h1 className="font-heading text-3xl leading-display text-n-1000 md:text-4xl">
          {es ? 'Pendientes' : 'To do'}
        </h1>
        <p role="status" className="mt-2 text-md text-n-700">{summary}</p>
        {feed && !feed.calendarLoaded && (
          <p role="alert" className="mt-4 rounded-md bg-notice px-4 py-3 text-sm text-n-1000">
            {es
              ? 'No se pudo cargar el calendario tributario, así que aquí faltan los vencimientos. Recargue la página para intentarlo de nuevo.'
              : 'The tax calendar could not be loaded, so due dates are missing here. Reload the page to try again.'}
          </p>
        )}
        {groups && !nit && groups.week.length + groups.month.length + groups.later.length > 0 && (
          <p className="mt-1 max-w-xl text-sm text-n-700">
            {es
              ? 'Las fechas cambian según el último dígito del NIT. Al cargar un balance se muestran solo las de la empresa.'
              : 'Dates depend on the last digit of the tax ID. Once a balance is loaded, only the company’s dates are shown.'}
          </p>
        )}
        {!groups ? (
          <LoadingRows />
        ) : (
          GROUPS.filter((k) => groups[k].length > 0).map((k) => (
            <PendingTable key={k} items={groups[k]} es={es} label={GROUP_LABEL[k][language]} />
          ))
        )}
      </div>

      <section aria-labelledby="ultimo-informe" className="self-start xl:border-l xl:border-n-200 xl:pl-10">
        <h2 id="ultimo-informe" className="font-heading text-xl text-n-1000">
          {es ? 'Último informe' : 'Latest report'}
        </h2>
        {loadingView ? (
          <LoadingRows />
        ) : view.hasData ? (
          <>
            <p className="mt-1 text-sm text-n-700">
              {[view.meta.empresa, view.meta.periodoActual].filter(Boolean).join(', ')}
            </p>
            <table className="tabla mt-4">
              <thead>
                <tr>
                  <th scope="col">{es ? 'Pesos' : 'COP'}</th>
                  <th scope="col" className="cifra">{view.meta.periodoActual}</th>
                  {view.meta.periodoComparativo && (
                    <th scope="col" className="cifra">{view.meta.periodoComparativo}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {figures.map((f) => (
                  <tr key={f.label}>
                    <th scope="row">{f.label}</th>
                    <td className="cifra font-semibold text-n-1000">{cop(f.value)}</td>
                    {view.meta.periodoComparativo && <td className="cifra text-n-700">{cop(f.prev)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            <Link
              href="/workspace/comando"
              className={cn('mt-4 inline-block text-sm font-semibold text-n-1000 underline underline-offset-4', FOCUS_LINK)}
            >
              {es ? 'Ver indicadores' : 'See indicators'}
            </Link>
          </>
        ) : failed ? (
          <p className="mt-2 text-md leading-body text-n-700">
            <BalanceUnread language={language} />
          </p>
        ) : (
          <>
            <p className="mt-2 text-md leading-body text-n-700">
              {es
                ? 'Aún no hay cifras. Suba el balance de prueba en Excel, CSV o PDF: se comprueba que cuadre y con él se calculan los estados financieros, los impuestos y los indicadores.'
                : 'No figures yet. Upload the trial balance as Excel, CSV or PDF: we check that it balances and use it for the financial statements, taxes and indicators.'}
            </p>
            <Link
              href="/workspace/intake"
              className="mt-5 inline-flex h-10 items-center rounded-md bg-n-900 px-4 text-sm font-semibold text-n-0 transition-colors hover:bg-n-1000 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 focus-visible:ring-offset-2 focus-visible:ring-offset-n-0"
            >
              {es ? 'Subir balance' : 'Upload balance'}
            </Link>
          </>
        )}
      </section>
    </div>
  );
}
