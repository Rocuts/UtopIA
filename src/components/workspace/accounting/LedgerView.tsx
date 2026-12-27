'use client';

/**
 * LedgerView — libro mayor, sólo lectura.
 *
 * El saldo viene del servidor (`GET /api/accounting/journal?view=ledger`,
 * `listLedgerLines`): acumulado de LA cuenta de cada renglón (débito − crédito)
 * desde el saldo anterior al periodo, en centavos exactos. Un renglón sin
 * `balance` se muestra «—», nunca un saldo calculado aquí. Los totales de
 * débito y crédito suman los renglones a la vista.
 */

import { useCallback, useMemo, useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { Button } from '@/components/ui/Button';
import { formatPesos, sumCOPStrings } from '@/lib/format/cop';
import { AccountAutocomplete, type AccountSuggestion } from './AccountAutocomplete';
import { displayEntryStatus, type EntryStatus } from './entry-status';
import { activePeriodOf, fetchPeriods, formatDay } from './periods';
import { controlClass, EntryStatusBadge, Field, LoadingRows, Notice, PeriodOptions, TableScroll } from './ui';

interface LedgerLine {
  id: string;
  entryId: string;
  entryNumber: number;
  entryDate: string;
  status: EntryStatus;
  /** Asiento de reverso que anula este original (contab-nomina-01). */
  reversedByEntryId?: string | null;
  description: string | null;
  account: { id: string; code: string; name: string };
  thirdParty: { id: string; legalName: string } | null;
  costCenter: { id: string; code: string; name: string } | null;
  debit: string;
  credit: string;
  /** Saldo acumulado de la cuenta tras el renglón (servidor, centavos exactos). */
  balance: string;
}

interface Ledger {
  lines: LedgerLine[];
  truncated?: boolean;
  /** Saldo anterior al periodo, por cuenta. Sólo con periodo elegido. */
  openingBalances?: { accountId: string; balance: string }[];
}

const DEBOUNCE_MS = 200;

const loadPeriods = (signal: AbortSignal) => fetchPeriods(new Date().getFullYear(), signal);

/** Movimiento del renglón: el lado sin valor va vacío, como en el libro. */
const movement = (v: string) => (Number(v) === 0 ? '' : formatPesos(v));

export function LedgerView() {
  const { t, language } = useLanguage();
  const ac = t.accounting;
  const es = language === 'es';

  // `null` = sin elegir: rige el periodo abierto. '' = todos.
  const [chosenPeriod, setChosenPeriod] = useState<string | null>(null);
  const [account, setAccount] = useState<AccountSuggestion | null>(null);
  const [thirdParty, setThirdParty] = useState('');
  const [costCenter, setCostCenter] = useState('');

  const { data: periods, loading: periodsLoading, error: periodsError } = useAsyncResource(loadPeriods);
  const periodId = chosenPeriod ?? activePeriodOf(periods ?? [])?.id ?? '';
  const accountId = account?.id ?? '';

  const load = useCallback(
    async (signal: AbortSignal): Promise<Ledger> => {
      await new Promise((r) => setTimeout(r, DEBOUNCE_MS));
      signal.throwIfAborted();
      const params = new URLSearchParams();
      if (periodId) params.set('period', periodId);
      if (accountId) params.set('account', accountId);
      if (thirdParty) params.set('thirdParty', thirdParty);
      if (costCenter) params.set('costCenter', costCenter);
      params.set('view', 'ledger');
      const res = await fetch(`/api/accounting/journal?${params.toString()}`, { signal });
      if (!res.ok) throw new Error('ledger_failed');
      const json = (await res.json()) as Ledger | LedgerLine[];
      return Array.isArray(json) ? { lines: json } : { ...json, lines: json.lines ?? [] };
    },
    [periodId, accountId, thirdParty, costCenter],
  );
  const { data, loading: ledgerLoading, error, reload } = useAsyncResource(periodsLoading ? null : load);
  const loading = periodsLoading || ledgerLoading;

  const lines = useMemo(() => data?.lines ?? [], [data]);
  const truncated = data?.truncated === true;
  const opening = accountId
    ? data?.openingBalances?.find((o) => o.accountId === accountId)?.balance
    : undefined;

  const totals = useMemo(() => {
    const debit = sumCOPStrings(lines.map((l) => l.debit));
    const credit = sumCOPStrings(lines.map((l) => l.credit));
    return { debit, credit, diff: sumCOPStrings([debit, `-${credit}`]) };
  }, [lines]);
  // Sólo el mayor completo de un periodo tiene que cuadrar; un filtro lo parte.
  const whole = !accountId && !thirdParty && !costCenter && !truncated;
  const unbalanced = whole && Number(totals.diff) !== 0;

  return (
    <>
      <section
        aria-label={es ? 'Filtros' : 'Filters'}
        className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[14rem_minmax(0,1fr)_13rem_9rem]"
      >
        <Field label={ac.period} htmlFor="ledger-period">
          <select
            id="ledger-period"
            className={controlClass}
            value={periodId}
            onChange={(e) => setChosenPeriod(e.target.value)}
          >
            <option value="">{es ? 'Todos los periodos' : 'All periods'}</option>
            <PeriodOptions periods={periods ?? []} />
          </select>
        </Field>
        <Field label={ac.account} htmlFor="ledger-account">
          <AccountAutocomplete
            id="ledger-account"
            value={account}
            onSelect={setAccount}
            placeholder={es ? 'Todas. Código o nombre' : 'All. Code or name'}
          />
        </Field>
        <Field label={ac.thirdParty} htmlFor="ledger-tp">
          <input
            id="ledger-tp"
            type="text"
            className={controlClass}
            value={thirdParty}
            onChange={(e) => setThirdParty(e.target.value)}
            placeholder={es ? 'NIT o nombre' : 'Tax ID or name'}
          />
        </Field>
        <Field label={ac.costCenter} htmlFor="ledger-cc">
          <input
            id="ledger-cc"
            type="text"
            className={controlClass}
            value={costCenter}
            onChange={(e) => setCostCenter(e.target.value)}
            placeholder={es ? 'Código' : 'Code'}
          />
        </Field>
      </section>

      {loading ? (
        <LoadingRows label={ac.loading} />
      ) : error || periodsError ? (
        <Notice alert action={<Button variant="secondary" onClick={() => void reload()}>{ac.retry}</Button>}>
          {es
            ? 'No se pudo cargar el libro mayor. Revise la conexión y vuelva a intentar.'
            : 'The general ledger could not be loaded. Check your connection and try again.'}
        </Notice>
      ) : lines.length === 0 ? (
        <p className="max-w-2xl text-md leading-body text-n-700">
          {es
            ? 'No hay movimientos contabilizados con esos filtros. Los borradores no aparecen en el mayor.'
            : 'There are no posted movements with those filters. Drafts do not appear in the ledger.'}
          {opening !== undefined &&
            (es ? ` Saldo anterior de la cuenta: ${formatPesos(opening)}.` : ` Account opening balance: ${formatPesos(opening)}.`)}
        </p>
      ) : (
        <div className="space-y-4">
          {truncated && (
            <div role="status">
              <Notice>
                {es
                  ? `Se muestran las primeras ${lines.length} líneas; el mayor tiene más movimientos. Filtre por periodo o cuenta para verlo completo.`
                  : `Showing the first ${lines.length} lines; the ledger has more movements. Filter by period or account to see it in full.`}
              </Notice>
            </div>
          )}
          {unbalanced && (
            <Notice alert>
              {es
                ? `El mayor no cuadra: los débitos y los créditos difieren en ${formatPesos(totals.diff.replace('-', ''))}.`
                : `The ledger does not balance: debits and credits differ by ${formatPesos(totals.diff.replace('-', ''))}.`}
            </Notice>
          )}
          <TableScroll>
            <table className="tabla min-w-[64rem]">
              <thead>
                <tr>
                  <th scope="col">{ac.date}</th>
                  <th scope="col">{ac.entry}</th>
                  <th scope="col">{ac.account}</th>
                  <th scope="col">{ac.description}</th>
                  <th scope="col">{ac.thirdParty}</th>
                  <th scope="col">{ac.costCenter}</th>
                  <th scope="col" className="cifra">{ac.debit}</th>
                  <th scope="col" className="cifra">{ac.credit}</th>
                  <th scope="col" className="cifra">{ac.balance}</th>
                </tr>
              </thead>
              <tbody>
                {opening !== undefined && (
                  <tr>
                    <td colSpan={8} className="text-n-700">{es ? 'Saldo anterior' : 'Opening balance'}</td>
                    <td className="cifra font-medium text-n-1000">{formatPesos(opening)}</td>
                  </tr>
                )}
                {lines.map((l) => {
                  const status = displayEntryStatus(l);
                  return (
                    <tr key={l.id}>
                      <td className="whitespace-nowrap">{formatDay(l.entryDate, language)}</td>
                      <td className="whitespace-nowrap text-n-700">
                        {l.entryNumber}
                        {/* En el mayor todo está contabilizado: sólo se marca lo distinto. */}
                        {status !== 'posted' && (
                          <span className="ml-2"><EntryStatusBadge status={status} /></span>
                        )}
                      </td>
                      <td className="min-w-52">
                        <span className="mr-2 text-n-1000">{l.account.code}</span>
                        <span className="text-n-700">{l.account.name}</span>
                      </td>
                      <td className="text-n-700">{l.description ?? ''}</td>
                      <td className="text-n-700">{l.thirdParty?.legalName ?? ''}</td>
                      <td className="text-n-700" title={l.costCenter?.name}>{l.costCenter?.code ?? ''}</td>
                      <td className="cifra text-n-1000">{movement(l.debit)}</td>
                      <td className="cifra text-n-1000">{movement(l.credit)}</td>
                      {/* Débito − crédito: el saldo crédito (pasivo, patrimonio,
                          ingresos) es negativo por naturaleza, no una alerta. */}
                      <td className="cifra font-medium text-n-1000">{formatPesos(l.balance)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="total">
                  <th scope="row" colSpan={6}>
                    {truncated ? (es ? 'Totales de las líneas mostradas' : 'Totals for the lines shown') : ac.totals}
                  </th>
                  <td className="cifra">{formatPesos(totals.debit)}</td>
                  <td className="cifra">{formatPesos(totals.credit)}</td>
                  <td className="cifra">{accountId && !truncated ? formatPesos(lines[lines.length - 1].balance) : ''}</td>
                </tr>
              </tfoot>
            </table>
          </TableScroll>
          <p className="text-xs text-n-700">
            {es
              ? 'Saldo = débitos menos créditos de la cuenta. En pasivo, patrimonio e ingresos es normal que sea negativo.'
              : 'Balance = account debits minus credits. It is normally negative for liabilities, equity and revenue.'}
          </p>
        </div>
      )}
    </>
  );
}
