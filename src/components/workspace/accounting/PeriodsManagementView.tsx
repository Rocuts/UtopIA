'use client';

/**
 * PeriodsManagementView — periodos contables del año con sus acciones.
 *
 * La API valida solapes, concurrencia y transiciones de estado; aquí sólo se
 * pide la acción y se vuelve a cargar la lista.
 */

import { useCallback, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/design-system/components/Toast';
import { useAsyncResource } from '@/hooks/useAsyncResource';

import { ClosePeriodConfirmDialog } from './ClosePeriodConfirmDialog';
import { OpenPeriodModal } from './OpenPeriodModal';
import { isAnnualClosePeriod, periodMonthLabel } from './period-close';
import { fetchPeriods, formatDay, periodName, type AccountingPeriod } from './periods';
import { QuickStartPeriodButton } from './QuickStartPeriodButton';
import { controlClass, Field, LoadingRows, Notice, Page, PeriodStatusBadge, TableScroll } from './ui';

const NO_PERIODS: AccountingPeriod[] = [];

interface PeriodsPayload {
  /** Periodos del año filtrado. */
  periods: AccountingPeriod[];
  /** Total sin filtro (distingue «nada creado» de «nada en este año»); `null` = N/D. */
  total: number | null;
}

async function loadYear(year: number, signal: AbortSignal): Promise<PeriodsPayload> {
  const [periods, all] = await Promise.all([
    fetchPeriods(year, signal),
    fetchPeriods(undefined, signal).catch(() => null),
  ]);
  return { periods, total: all?.length ?? null };
}

export function PeriodsManagementView() {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const es = language === 'es';
  const ac = t.accounting;
  const pt = ac.periods;
  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();

  const [year, setYear] = useState<number>(currentYear);
  const [openModal, setOpenModal] = useState(false);
  const [closeTarget, setCloseTarget] = useState<AccountingPeriod | null>(null);
  const [actionInFlightId, setActionInFlightId] = useState<string | null>(null);

  const load = useCallback((signal: AbortSignal) => loadYear(year, signal), [year]);
  const { data, loading, error, reload } = useAsyncResource(load);
  const periods = data?.periods ?? NO_PERIODS;
  const noneCreated = data?.total === 0;

  const performAction = useCallback(
    async (period: AccountingPeriod, action: 'lock' | 'reopen') => {
      setActionInFlightId(period.id);
      try {
        const res = await fetch(`/api/accounting/periods/${action}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ periodId: period.id }),
        });
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          const code = json.error ?? 'action_failed';
          toast(
            'error',
            code === 'period_must_be_closed_first'
              ? es ? 'Primero cierre el periodo; después se puede bloquear.' : 'Close the period first; then it can be locked.'
              : `Error: ${code.replace(/_/g, ' ')}`,
            6000,
          );
          return;
        }
        const name = periodName(period, language);
        toast(
          'success',
          action === 'lock'
            ? es ? `${name} quedó bloqueado` : `${name} is locked`
            : es ? `${name} quedó abierto de nuevo` : `${name} is open again`,
        );
        await reload();
      } catch {
        toast('error', pt.networkError);
      } finally {
        setActionInFlightId(null);
      }
    },
    [reload, es, language, pt.networkError, toast],
  );

  const yearOptions = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1];

  return (
    <Page
      title={pt.title}
      subtitle={
        es
          ? 'Un periodo abierto admite asientos. Al cerrarlo deja de admitirlos y se puede reabrir; al bloquearlo, el cierre es definitivo.'
          : 'An open period takes entries. Closing it stops them and can be undone; locking it is final.'
      }
      actions={
        <Button onClick={() => setOpenModal(true)}>{es ? 'Abrir nuevo periodo' : 'Open new period'}</Button>
      }
    >
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label={es ? 'Año' : 'Year'} htmlFor="periodos-anio" className="w-32">
          <select
            id="periodos-anio"
            className={controlClass}
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </Field>
      </div>

      {loading ? (
        <LoadingRows label={ac.loading} />
      ) : error ? (
        <Notice alert action={<Button variant="secondary" onClick={() => void reload()}>{ac.retry}</Button>}>
          {es
            ? 'No se pudieron cargar los periodos. Revise la conexión y vuelva a intentar.'
            : 'The periods could not be loaded. Check your connection and try again.'}
        </Notice>
      ) : periods.length === 0 ? (
        noneCreated ? (
          <QuickStartPeriodButton
            year={currentYear}
            month={now.getMonth() + 1}
            onPeriodOpened={() => void reload()}
          />
        ) : (
          <p className="text-md text-n-700">
            {es ? `No hay periodos creados en ${year}.` : `No periods created in ${year}.`}
          </p>
        )
      ) : (
        <TableScroll>
          <table className="tabla min-w-[48rem] [&_tbody_td]:align-middle [&_tbody_th]:align-middle">
            <thead>
              <tr>
                <th scope="col">{ac.period}</th>
                <th scope="col">{ac.statusLabel}</th>
                <th scope="col">{es ? 'Desde' : 'From'}</th>
                <th scope="col">{es ? 'Hasta' : 'To'}</th>
                <th scope="col">{es ? 'Cerrado el' : 'Closed on'}</th>
                <th scope="col" className="cifra">{es ? 'Acciones' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {periods.map((p) => {
                const inFlight = actionInFlightId === p.id;
                const annual = isAnnualClosePeriod(p);
                return (
                  <tr key={p.id}>
                    <th scope="row" className="font-medium!">
                      {periodMonthLabel(p.month, language)}
                      {annual && ' (13)'}
                    </th>
                    <td><PeriodStatusBadge status={p.status} /></td>
                    <td className="text-n-700">{formatDay(p.startsAt, language)}</td>
                    <td className="text-n-700">{formatDay(p.endsAt, language)}</td>
                    <td className="text-n-700">
                      {p.closedAt
                        ? new Date(p.closedAt).toLocaleDateString(es ? 'es-CO' : 'en-US', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                          })
                        : ''}
                    </td>
                    <td className="cifra">
                      <span className="inline-flex gap-2">
                        {p.status === 'open' && (
                          <Button size="sm" variant="secondary" disabled={inFlight} onClick={() => setCloseTarget(p)}>
                            {annual ? pt.annualCloseAction : es ? 'Cerrar' : 'Close'}
                          </Button>
                        )}
                        {p.status === 'closed' && (
                          <Button size="sm" variant="secondary" disabled={inFlight} onClick={() => performAction(p, 'reopen')}>
                            {es ? 'Reabrir' : 'Reopen'}
                          </Button>
                        )}
                        {/* El período 13 lo bloquea el proceso de cierre tras su
                            asiento; bloquearlo antes impediría contabilizarlo. */}
                        {(p.status === 'closed' || (p.status === 'open' && !annual)) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={inFlight}
                            title={p.status === 'open' ? (es ? 'Requiere cierre previo' : 'Must close first') : undefined}
                            onClick={() => performAction(p, 'lock')}
                          >
                            {es ? 'Bloquear' : 'Lock'}
                          </Button>
                        )}
                        {p.status === 'locked' && (
                          <span className="leading-8 text-n-700">{es ? 'Definitivo' : 'Final'}</span>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScroll>
      )}

      <p className="mt-6 max-w-3xl text-sm leading-body text-n-700">{pt.annualCloseHint}</p>

      <OpenPeriodModal
        open={openModal}
        onClose={() => setOpenModal(false)}
        existingPeriods={periods}
        defaultYear={year}
        onPeriodOpened={() => {
          setOpenModal(false);
          void reload();
        }}
      />
      <ClosePeriodConfirmDialog
        period={closeTarget}
        onClose={() => setCloseTarget(null)}
        onClosed={() => {
          setCloseTarget(null);
          void reload();
        }}
      />
    </Page>
  );
}
