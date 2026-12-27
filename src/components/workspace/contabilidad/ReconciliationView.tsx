'use client';

/**
 * ReconciliationView — conciliación bancaria del periodo: una fila por cuenta
 * con el saldo en libros, el del extracto, la diferencia y lo que se puede
 * hacer con ella.
 */

import { useCallback, useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import type { BankAccountRow, ReconciliationStatus } from '@/lib/accounting/banking/types';
import { formatPesos } from '@/lib/format/cop';
import { cn } from '@/lib/utils';
import { activePeriodOf, fetchPeriods, formatDay, periodName } from '../accounting/periods';
import { controlClass, Field, LinkButton, LoadingRows, Notice, PeriodOptions, TableScroll } from '../accounting/ui';
import { BankAccountForm, type BankAccountFormData } from './BankAccountForm';
import { ImportStatementDialog } from './ImportStatementDialog';
import { diffColor, isNotReconcilable } from './recon-display';

/** El servidor responde 503 con este código cuando el módulo está apagado. */
const DISABLED = 'bank_recon_disabled';

async function failure(res: Response): Promise<Error> {
  const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
  return new Error(body.error === DISABLED ? DISABLED : (body.message ?? `Error ${res.status}`));
}

async function fetchAccounts(signal: AbortSignal): Promise<BankAccountRow[]> {
  const res = await fetch('/api/accounting/banking/accounts', { signal });
  if (!res.ok) throw await failure(res);
  const data = (await res.json()) as BankAccountRow[];
  return Array.isArray(data) ? data : [];
}

const loadPeriods = (signal: AbortSignal) => fetchPeriods(new Date().getFullYear(), signal);

export function ReconciliationView() {
  const { t, language } = useLanguage();
  const ac = t.accounting;
  const rt = ac.reconciliation;
  const es = language === 'es';

  const accountsRes = useAsyncResource(fetchAccounts);
  const periodsRes = useAsyncResource(loadPeriods);
  const accounts = accountsRes.data ?? [];
  const periods = periodsRes.data ?? [];

  const [pickedPeriodId, setPickedPeriodId] = useState<string | null>(null);
  const periodId = pickedPeriodId ?? activePeriodOf(periods)?.id ?? '';
  const period = periods.find((p) => p.id === periodId);

  const loadStatus = useCallback(
    async (signal: AbortSignal): Promise<ReconciliationStatus[]> => {
      const res = await fetch(`/api/accounting/banking/status?periodId=${encodeURIComponent(periodId)}`, { signal });
      if (!res.ok) throw await failure(res);
      const data = (await res.json()) as ReconciliationStatus[];
      return Array.isArray(data) ? data : [];
    },
    [periodId],
  );
  const statusRes = useAsyncResource(periodId ? loadStatus : null);

  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState<BankAccountRow | null>(null);
  const [reconcilingId, setReconcilingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function handleSaveAccount(data: BankAccountFormData) {
    const res = await fetch('/api/accounting/banking/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw await failure(res);
    setAdding(false);
    await accountsRes.reload({ silent: true });
    void statusRes.reload({ silent: true });
  }

  async function handleReconcile(account: BankAccountRow) {
    setReconcilingId(account.id);
    setActionError(null);
    try {
      const res = await fetch('/api/accounting/banking/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ periodId, bankAccountId: account.id }),
      });
      if (!res.ok) throw await failure(res);
      await statusRes.reload({ silent: true });
    } catch (err) {
      const reason = err instanceof Error ? err.message : '';
      setActionError(
        es
          ? `No se pudo conciliar ${account.bankName} ${account.accountNumber}. ${reason}`
          : `${account.bankName} ${account.accountNumber} could not be reconciled. ${reason}`,
      );
    } finally {
      setReconcilingId(null);
    }
  }

  if (accountsRes.loading || periodsRes.loading) return <LoadingRows label={ac.loading} />;

  const loadError = accountsRes.error ?? periodsRes.error;
  if (loadError) {
    if ((loadError as Error).message === DISABLED) {
      return (
        <Notice>
          {es
            ? 'La conciliación bancaria no está activada en esta instalación. Quien la administra puede activarla.'
            : 'Bank reconciliation is not enabled on this installation. Its administrator can enable it.'}
        </Notice>
      );
    }
    return (
      <Notice
        alert
        action={
          <Button
            variant="secondary"
            onClick={() => {
              void accountsRes.reload();
              void periodsRes.reload();
            }}
          >
            {ac.retry}
          </Button>
        }
      >
        {es
          ? 'No se pudieron cargar las cuentas bancarias. Revise la conexión y vuelva a intentar.'
          : 'The bank accounts could not be loaded. Check your connection and try again.'}
      </Notice>
    );
  }

  const form = (
    <BankAccountForm onSave={handleSaveAccount} onCancel={() => setAdding(false)} />
  );

  if (accounts.length === 0) {
    return adding ? (
      form
    ) : (
      <div className="max-w-2xl">
        <p className="text-md leading-body text-n-700">
          {es
            ? 'Aún no hay cuentas bancarias. Registre la primera con su cuenta contable; después se importa el extracto y se comparan los saldos.'
            : 'There are no bank accounts yet. Register the first one with its ledger account; then import the statement and compare balances.'}
        </p>
        <Button className="mt-4" onClick={() => setAdding(true)}>
          {es ? 'Agregar cuenta bancaria' : 'Add bank account'}
        </Button>
      </div>
    );
  }

  if (!period) {
    return (
      <div className="max-w-2xl">
        <p className="text-md leading-body text-n-700">
          {es
            ? 'La conciliación se hace por periodo y este año no hay ninguno creado.'
            : 'Reconciliation is done per period and none has been created this year.'}
        </p>
        <div className="mt-4">
          <LinkButton href="/workspace/contabilidad/periodos" variant="primary">
            {es ? 'Abrir un periodo' : 'Open a period'}
          </LinkButton>
        </div>
      </div>
    );
  }

  const statuses = statusRes.data ?? [];
  const statusLabel = (s: ReconciliationStatus) =>
    s.status === 'balanced'
      ? { tone: 'success' as const, text: es ? 'Conciliada' : 'Reconciled' }
      : s.status === 'reviewed'
        ? { tone: 'success' as const, text: es ? 'Revisada' : 'Reviewed' }
        : { tone: 'warning' as const, text: es ? 'Pendiente' : 'Pending' };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <Field label={ac.period} htmlFor="conciliacion-periodo" className="w-full sm:w-64">
          <select
            id="conciliacion-periodo"
            className={controlClass}
            value={periodId}
            onChange={(e) => {
              setPickedPeriodId(e.target.value);
              setActionError(null);
            }}
          >
            <PeriodOptions periods={periods} />
          </select>
        </Field>
        {!adding && (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            {es ? 'Agregar cuenta bancaria' : 'Add bank account'}
          </Button>
        )}
      </div>

      {adding && <div className="mb-8 border-y border-n-200 py-5">{form}</div>}
      {actionError && (
        <div className="mb-4">
          <Notice alert>{actionError}</Notice>
        </div>
      )}

      {statusRes.loading ? (
        <LoadingRows label={ac.loading} />
      ) : statusRes.error ? (
        <Notice alert action={<Button variant="secondary" onClick={() => void statusRes.reload()}>{ac.retry}</Button>}>
          {es
            ? 'No se pudo cargar el estado de la conciliación. Revise la conexión y vuelva a intentar.'
            : 'The reconciliation status could not be loaded. Check your connection and try again.'}
        </Notice>
      ) : (
        <TableScroll>
          <table className="tabla min-w-[62rem]">
            <caption className="sr-only">
              {es
                ? `Conciliación de ${periodName(period, language)}`
                : `Reconciliation for ${periodName(period, language)}`}
            </caption>
            <thead>
              <tr>
                <th scope="col">{es ? 'Cuenta bancaria' : 'Bank account'}</th>
                <th scope="col" className="cifra">{es ? 'Saldo en libros' : 'Book balance'}</th>
                <th scope="col" className="cifra">{es ? 'Saldo del extracto' : 'Statement balance'}</th>
                <th scope="col" className="cifra">{es ? 'Diferencia' : 'Difference'}</th>
                <th scope="col" className="pl-6!">{ac.statusLabel}</th>
                <th scope="col" className="cifra">{es ? 'Acciones' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((account) => {
                const status = statuses.find((s) => s.bankAccountId === account.id);
                const notReconcilable = status ? isNotReconcilable(status) : false;
                const label = status ? statusLabel(status) : null;
                return (
                  <tr key={account.id}>
                    <th scope="row">
                      <span className="block font-medium">{account.bankName}</span>
                      <span className="block tabular-nums text-n-700">{account.accountNumber}</span>
                      {account.holderName && <span className="block text-n-700">{account.holderName}</span>}
                    </th>
                    <td className="cifra text-n-1000">
                      {status ? formatPesos(status.ledgerBalanceCop) : rt.notAvailable}
                    </td>
                    <td className="cifra text-n-1000">
                      {status?.bankBalanceCop == null ? rt.notAvailable : formatPesos(status.bankBalanceCop)}
                      {status?.lastStatementDate && (
                        <span className="block text-xs text-n-700">
                          {es ? 'Corte' : 'As of'} {formatDay(String(status.lastStatementDate), language)}
                        </span>
                      )}
                    </td>
                    <td className={cn('cifra font-semibold', status && diffColor(status.blocking, status.differenceCop))}>
                      {!status || notReconcilable ? rt.notAvailable : formatPesos(status.differenceCop)}
                    </td>
                    <td className="max-w-72 pl-6!">
                      {status && notReconcilable ? (
                        <>
                          <span className="block text-n-1000">{rt.notReconcilable}</span>
                          {status.reason && (
                            <span className="mt-0.5 block text-n-700">
                              {rt.reason}: {status.reason}
                            </span>
                          )}
                        </>
                      ) : status && label ? (
                        <>
                          <Badge variant="status" status={label.tone}>{label.text}</Badge>
                          <span className="mt-1 block text-n-700">
                            {es
                              ? `${status.matchedCount} movimientos conciliados, ${status.unmatchedCount} por conciliar`
                              : `${status.matchedCount} movements matched, ${status.unmatchedCount} to match`}
                          </span>
                        </>
                      ) : (
                        <span className="text-n-700">
                          {es
                            ? 'Sin estado en este periodo. Importe el extracto para empezar.'
                            : 'No status for this period. Import the statement to begin.'}
                        </span>
                      )}
                      {status?.blocking && (
                        <span className="mt-0.5 block font-semibold text-danger">
                          {es ? 'Impide cerrar el periodo' : 'Prevents closing the period'}
                        </span>
                      )}
                    </td>
                    <td className="cifra">
                      <span className="inline-flex gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setImporting(account)}>
                          {es ? 'Importar extracto' : 'Import statement'}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={reconcilingId === account.id}
                          disabled={reconcilingId !== null}
                          onClick={() => void handleReconcile(account)}
                        >
                          {es ? 'Conciliar' : 'Reconcile'}
                        </Button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScroll>
      )}

      {importing && (
        <ImportStatementDialog
          bankAccount={importing}
          onClose={() => setImporting(null)}
          onImported={() => {
            setImporting(null);
            setActionError(null);
            void statusRes.reload({ silent: true });
          }}
        />
      )}
    </>
  );
}
