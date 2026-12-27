'use client';

/**
 * JournalEntryForm — captura de un asiento de doble partida.
 *
 * Rejilla pensada para teclado: Enter pasa a la casilla siguiente (salta
 * tercero y centro de costo si la cuenta no los pide) y al final del renglón
 * abre otro; ↑ y ↓ cambian de renglón. Los totales y la diferencia quedan
 * siempre a la vista en la barra inferior.
 *
 * Contrato:
 *   - Los montos viven como texto del usuario («1.234.567,89») y se convierten
 *     con los helpers de `@/lib/format/cop` al enviar.
 *   - Totales en centavos con `sumCOPStrings()`.
 *   - Contabilizar o guardar exige asiento cuadrado, débito O crédito en cada
 *     renglón y el tercero o centro de costo que pida la cuenta. Si falta uno,
 *     se crea desde la misma casilla sin perder lo capturado.
 *
 * POST /api/accounting/journal { periodId, entryDate, description, status,
 * lines, sourceType }. El workspace lo resuelve el servidor.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { TrashIcon } from '@/components/ui/icons';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';
import { formatPesos, sumCOPStrings } from '@/lib/format/cop';
import { amountForTotals, findAmountIssues, parseLineAmount } from './journal-amounts';
import { AccountAutocomplete, type AccountSuggestion } from './AccountAutocomplete';
import { CostCenterDialog, ThirdPartyDialog } from './AuxiliaryDialogs';
import { CostCenterPicker, ThirdPartyPicker } from './AuxiliaryPickers';
import type { CostCenter, ThirdParty } from './auxiliaries';
import { gridCellClass } from './RecordCombobox';
import { defaultEntryDate, inPeriod, periodName, type AccountingPeriod } from './periods';
import { controlClass, Field, Notice, PeriodOptions } from './ui';

interface DraftLine {
  id: string;
  account: AccountSuggestion | null;
  thirdParty: ThirdParty | null;
  costCenter: CostCenter | null;
  description: string;
  /** Texto del usuario («1.234.567,89»). Vacío = 0. */
  debit: string;
  /** Texto del usuario. Vacío = 0. */
  credit: string;
}

export interface JournalEntryFormProps {
  periods: AccountingPeriod[];
  /** Periodo elegido al abrir (el abierto). */
  defaultPeriodId: string | null;
}

/** El cierre anual es un solo instante, el último de diciembre: sus asientos llevan ese. */
function entryTimestamp(period: AccountingPeriod | undefined, day: string): string {
  return period?.month === 13 ? period.endsAt : day;
}

function newLine(): DraftLine {
  return {
    id:
      typeof window !== 'undefined' && window.crypto?.randomUUID
        ? window.crypto.randomUUID()
        : `l-${Math.random().toString(36).slice(2)}`,
    account: null,
    thirdParty: null,
    costCenter: null,
    description: '',
    debit: '',
    credit: '',
  };
}

// ─── Component ───────────────────────────────────────────────────────────────

export function JournalEntryForm({
  periods,
  defaultPeriodId,
}: JournalEntryFormProps) {
  const { t, language } = useLanguage();
  const router = useRouter();
  const formId = useId();
  const ac = t.accounting;
  const es = language === 'es';

  // ─── Header state ─────────────────────────────────────────────────────────
  const [periodId, setPeriodId] = useState<string>(
    defaultPeriodId ?? periods.find((p) => p.status === 'open')?.id ?? '',
  );
  const [entryDate, setEntryDate] = useState<string>(() =>
    defaultEntryDate(periods.find((p) => p.id === periodId) ?? null),
  );
  const [description, setDescription] = useState<string>('');

  // ─── Lines state ──────────────────────────────────────────────────────────
  const [lines, setLines] = useState<DraftLine[]>(() => [newLine(), newLine()]);

  // ─── Form-level state ─────────────────────────────────────────────────────
  const [submitting, setSubmitting] = useState<null | 'draft' | 'posted'>(null);
  const [error, setError] = useState<string | null>(null);
  const gridRef = useRef<HTMLTableSectionElement>(null);
  const focusLastLineRef = useRef(false);
  // Tercero o centro de costo que se está creando desde una línea.
  const [creating, setCreating] = useState<{
    kind: 'thirdParty' | 'costCenter';
    lineId: string;
    text: string;
  } | null>(null);

  // ─── Montos: parseCOPStrict (auditoría reportes-export-06) ────────────────
  // Una entrada no interpretable NO se convierte en "0": se muestra el error y
  // se bloquean los dos envíos (borrador y posteo).
  const amountIssues = useMemo(() => findAmountIssues(lines), [lines]);
  const amountIssueMessage = useMemo(() => {
    const first = amountIssues[0];
    if (!first) return null;
    const template =
      first.kind === 'negative' ? ac.validationAmountNegative : ac.validationAmountInvalid;
    return template.replace('{n}', String(first.line));
  }, [amountIssues, ac]);

  // ─── Totals (live, in centavos via BigInt to avoid float drift) ───────────
  const totals = useMemo(() => {
    const debitStr = sumCOPStrings(lines.map((l) => amountForTotals(l.debit)));
    const creditStr = sumCOPStrings(lines.map((l) => amountForTotals(l.credit)));
    const diffStr = sumCOPStrings([debitStr, '-' + creditStr.replace(/^-/, '')]);
    const isBalanced = Number(debitStr) === Number(creditStr);
    return {
      debit: debitStr,
      credit: creditStr,
      diff: diffStr,
      isBalanced,
    };
  }, [lines]);

  // ─── Validation ───────────────────────────────────────────────────────────
  const validation = useMemo(() => {
    const errors: string[] = [];
    if (!description.trim()) errors.push(ac.validationDescriptionRequired);
    const period = periods.find((p) => p.id === periodId);
    if (!period) errors.push(language === 'es' ? 'Seleccione un periodo' : 'Select a period');
    else if (!inPeriod(period, entryDate)) {
      const name = periodName(period, language).toLowerCase();
      errors.push(
        language === 'es' ? `La fecha no está dentro del periodo elegido (${name})` : `The date is outside the chosen period (${name})`,
      );
    }

    if (amountIssueMessage) errors.push(amountIssueMessage);

    let nonEmptyLines = 0;
    for (const [index, ln] of lines.entries()) {
      const d = Number(amountForTotals(ln.debit));
      const c = Number(amountForTotals(ln.credit));
      const hasAmount = d > 0 || c > 0;
      if (!hasAmount && !ln.account) continue; // empty draft row, skip
      nonEmptyLines += 1;

      if (!ln.account) {
        errors.push(ac.validationLineRequired);
        break;
      }
      if (d > 0 && c > 0) {
        errors.push(language === 'es' ? 'Una línea no puede tener débito y crédito a la vez' : 'A line cannot hold both a debit and a credit');
        break;
      }
      if (!hasAmount) {
        errors.push(ac.validationLineRequired);
        break;
      }
      const missing =
        ln.account.requiresThirdParty && !ln.thirdParty
          ? language === 'es' ? 'tercero' : 'a third party'
          : ln.account.requiresCostCenter && !ln.costCenter
            ? language === 'es' ? 'centro de costo' : 'a cost center'
            : null;
      if (missing) {
        errors.push(
          language === 'es'
            ? `Línea ${index + 1}: la cuenta ${ln.account.code} exige ${missing}`
            : `Line ${index + 1}: account ${ln.account.code} requires ${missing}`,
        );
        break;
      }
    }
    if (nonEmptyLines < 2) {
      errors.push(language === 'es' ? 'Un asiento requiere al menos 2 líneas' : 'A journal entry needs at least 2 lines');
    }
    if (!totals.isBalanced) {
      errors.push(ac.validationUnbalanced);
    }
    return { errors, ok: errors.length === 0 };
  }, [lines, description, periods, periodId, entryDate, totals.isBalanced, ac, language, amountIssueMessage]);

  // ─── Handlers ─────────────────────────────────────────────────────────────
  const updateLine = useCallback(
    (id: string, patch: Partial<DraftLine>) => {
      setError(null);
      setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    },
    [],
  );

  const addLine = useCallback(() => {
    focusLastLineRef.current = true;
    setLines((prev) => [...prev, newLine()]);
  }, []);

  const removeLine = useCallback((id: string) => {
    setLines((prev) => (prev.length <= 2 ? prev : prev.filter((l) => l.id !== id)));
  }, []);

  // Lock the cell that's not being edited: if the user types in `debit`,
  // we clear `credit` (and vice-versa) so a single line never carries both.
  const handleDebitChange = useCallback(
    (id: string, val: string) => {
      const normalized = val;
      setLines((prev) =>
        prev.map((l) =>
          l.id === id
            ? { ...l, debit: normalized, credit: normalized.trim() === '' ? l.credit : '' }
            : l,
        ),
      );
    },
    [],
  );

  const handleCreditChange = useCallback(
    (id: string, val: string) => {
      const normalized = val;
      setLines((prev) =>
        prev.map((l) =>
          l.id === id
            ? { ...l, credit: normalized, debit: normalized.trim() === '' ? l.debit : '' }
            : l,
        ),
      );
    },
    [],
  );

  const submit = useCallback(
    async (status: 'draft' | 'posted') => {
      setError(null);
      if (amountIssueMessage) {
        setError(amountIssueMessage);
        return;
      }
      // El servidor aplica la partida doble también a los borradores.
      if (!validation.ok) {
        setError(validation.errors[0] ?? ac.errorGeneric);
        return;
      }
      setSubmitting(status);
      try {
        const payloadLines = lines
          .filter((l) => {
            const d = Number(amountForTotals(l.debit));
            const c = Number(amountForTotals(l.credit));
            return l.account && (d > 0 || c > 0);
          })
          .map((l) => ({
            accountId: l.account!.id,
            thirdPartyId: l.thirdParty?.id ?? null,
            costCenterId: l.costCenter?.id ?? null,
            description: l.description.trim() || null,
            // Ya validados por findAmountIssues: nunca null aquí.
            debit: parseLineAmount(l.debit) ?? '0',
            credit: parseLineAmount(l.credit) ?? '0',
          }));

        const res = await fetch('/api/accounting/journal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            periodId,
            entryDate: entryTimestamp(periods.find((p) => p.id === periodId), entryDate),
            description: description.trim(),
            status,
            lines: payloadLines,
            sourceType: 'manual',
          }),
        });

        if (!res.ok) {
          let msg = ac.errorGeneric;
          try {
            const j = (await res.json()) as { error?: string; message?: string };
            msg = j.message ?? j.error ?? msg;
          } catch {
            /* ignore */
          }
          throw new Error(msg);
        }

        router.push('/workspace/contabilidad');
        router.refresh();
      } catch (err) {
        const msg = err instanceof Error ? err.message : ac.errorGeneric;
        setError(msg);
      } finally {
        setSubmitting(null);
      }
    },
    [validation, description, lines, periods, periodId, entryDate, ac, router, amountIssueMessage],
  );

  // ─── Teclado ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!focusLastLineRef.current) return;
    focusLastLineRef.current = false;
    gridRef.current?.querySelector<HTMLInputElement>('tr:last-child [data-celda]')?.focus();
  }, [lines.length]);

  /** Lleva el foco a la siguiente casilla que haya que llenar; al final, abre renglón. */
  const advance = useCallback(
    (from: HTMLElement) => {
      const row = from.closest('tr');
      if (!row) return;
      const inRow = [...row.querySelectorAll<HTMLElement>('[data-celda]')];
      const rest = inRow.slice(inRow.indexOf(from) + 1).filter((c) => c.dataset.celda !== 'opcional');
      // Con débito escrito no hay crédito que capturar en el mismo renglón.
      const debitDone =
        from.dataset.columna === 'debit' && (from as HTMLInputElement).value.trim() !== '';
      const next = debitDone
        ? row.nextElementSibling?.querySelector<HTMLElement>('[data-celda]')
        : (rest[0] ?? row.nextElementSibling?.querySelector<HTMLElement>('[data-celda]'));
      if (next) next.focus();
      else addLine();
    },
    [addLine],
  );

  const advanceFromActive = useCallback(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) advance(active);
  }, [advance]);

  function handleGridKeyDown(e: React.KeyboardEvent<HTMLTableSectionElement>) {
    const target = e.target as HTMLElement;
    if (e.defaultPrevented || target.dataset.celda === undefined) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      advance(target);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const row = target.closest('tr');
      const sibling = e.key === 'ArrowDown' ? row?.nextElementSibling : row?.previousElementSibling;
      const cell = sibling?.querySelector<HTMLElement>(`[data-columna="${target.dataset.columna}"]`);
      if (cell) {
        e.preventDefault();
        cell.focus();
      }
    }
  }

  // ─── Render ───────────────────────────────────────────────────────────────
  const hasAmounts = Number(totals.debit) > 0 || Number(totals.credit) > 0;
  const diffAbs = totals.diff.replace(/^-/, '');
  const balanceText = !hasAmounts
    ? es ? 'Sin valores todavía' : 'No amounts yet'
    : totals.isBalanced
      ? ac.balanced
      : totals.diff.startsWith('-')
        ? es
          ? `Descuadre: faltan ${formatPesos(diffAbs)} en débitos`
          : `Out of balance: ${formatPesos(diffAbs)} missing in debits`
        : es
          ? `Descuadre: faltan ${formatPesos(diffAbs)} en créditos`
          : `Out of balance: ${formatPesos(diffAbs)} missing in credits`;

  return (
    <>
      <form
        onSubmit={(e) => e.preventDefault()}
        aria-label={ac.newEntry}
        className="flex flex-col gap-6"
      >
        <div className="grid gap-3 sm:grid-cols-[14rem_11rem_minmax(0,1fr)]">
          <Field label={ac.period} htmlFor={`${formId}-period`}>
            <select
              id={`${formId}-period`}
              className={controlClass}
              value={periodId}
              onChange={(e) => {
                const next = periods.find((p) => p.id === e.target.value);
                setPeriodId(e.target.value);
                setError(null);
                // La fecha sigue al periodo, salvo que ya caiga dentro de él.
                if (next && !inPeriod(next, entryDate)) setEntryDate(defaultEntryDate(next));
              }}
            >
              <option value="" disabled>{ac.selectPeriod}</option>
              <PeriodOptions periods={periods} />
            </select>
          </Field>
          <Field label={ac.date} htmlFor={`${formId}-date`}>
            <input
              id={`${formId}-date`}
              type="date"
              className={controlClass}
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
            />
          </Field>
          <Field label={ac.description} htmlFor={`${formId}-desc`}>
            <input
              id={`${formId}-desc`}
              type="text"
              className={controlClass}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={es ? 'Causación de la nómina de abril' : 'April payroll accrual'}
            />
          </Field>
        </div>

        <section aria-label={es ? 'Líneas del asiento' : 'Entry lines'}>
          <div className="relative overflow-x-auto">
            <table className="tabla min-w-[66rem] [&_tbody_td]:border-r [&_tbody_td]:border-r-n-200 [&_tbody_td]:p-0! [&_thead_th]:px-2! [&_tbody_td:first-child]:border-l [&_tbody_td:first-child]:border-l-n-200">
              <thead>
                <tr>
                  <th scope="col" className="w-10"><span className="sr-only">{es ? 'Línea' : 'Line'}</span></th>
                  <th scope="col">{ac.account}</th>
                  <th scope="col" className="w-44">{es ? 'Detalle' : 'Detail'}</th>
                  <th scope="col" className="w-52">{ac.thirdParty}</th>
                  <th scope="col" className="w-40">{ac.costCenter}</th>
                  <th scope="col" className="cifra w-36">{ac.debit}</th>
                  <th scope="col" className="cifra w-36">{ac.credit}</th>
                  <th scope="col" className="w-10"><span className="sr-only">{ac.removeLine}</span></th>
                </tr>
              </thead>
              <tbody ref={gridRef} onKeyDown={handleGridKeyDown}>
                {lines.map((ln, idx) => {
                  const cell = (name: string) => `${name}, ${es ? 'línea' : 'line'} ${idx + 1}`;
                  const debitBad = parseLineAmount(ln.debit) === null;
                  const creditBad = parseLineAmount(ln.credit) === null;
                  return (
                    <tr key={ln.id}>
                      <td className="text-center! leading-10 text-n-700">{idx + 1}</td>
                      <td>
                        <AccountAutocomplete
                          variant="grid"
                          value={ln.account}
                          onSelect={(acc) => updateLine(ln.id, { account: acc })}
                          onPicked={advanceFromActive}
                          ariaLabel={cell(ac.account)}
                          placeholder={es ? 'Código o nombre' : 'Code or name'}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          data-celda=""
                          data-columna="description"
                          value={ln.description}
                          onChange={(e) => updateLine(ln.id, { description: e.target.value })}
                          aria-label={cell(es ? 'Detalle' : 'Detail')}
                          className={gridCellClass}
                        />
                      </td>
                      <td>
                        <ThirdPartyPicker
                          variant="grid"
                          gridColumn="thirdParty"
                          optional={!ln.account?.requiresThirdParty}
                          value={ln.thirdParty}
                          onSelect={(thirdParty) => updateLine(ln.id, { thirdParty })}
                          onPicked={advanceFromActive}
                          onCreate={(text) => setCreating({ kind: 'thirdParty', lineId: ln.id, text })}
                          placeholder={ln.account?.requiresThirdParty ? (es ? 'Requerido' : 'Required') : ''}
                          ariaLabel={cell(ac.thirdParty)}
                          className={cn(ln.account?.requiresThirdParty && !ln.thirdParty && 'bg-notice')}
                        />
                      </td>
                      <td>
                        <CostCenterPicker
                          variant="grid"
                          gridColumn="costCenter"
                          optional={!ln.account?.requiresCostCenter}
                          value={ln.costCenter}
                          onSelect={(costCenter) => updateLine(ln.id, { costCenter })}
                          onPicked={advanceFromActive}
                          onCreate={(text) => setCreating({ kind: 'costCenter', lineId: ln.id, text })}
                          placeholder={ln.account?.requiresCostCenter ? (es ? 'Requerido' : 'Required') : ''}
                          ariaLabel={cell(ac.costCenter)}
                          className={cn(ln.account?.requiresCostCenter && !ln.costCenter && 'bg-notice')}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          data-celda=""
                          data-columna="debit"
                          value={ln.debit}
                          onChange={(e) => handleDebitChange(ln.id, e.target.value)}
                          aria-label={cell(ac.debit)}
                          aria-invalid={debitBad}
                          className={cn(gridCellClass, 'text-right')}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          data-celda=""
                          data-columna="credit"
                          value={ln.credit}
                          onChange={(e) => handleCreditChange(ln.id, e.target.value)}
                          aria-label={cell(ac.credit)}
                          aria-invalid={creditBad}
                          className={cn(gridCellClass, 'text-right')}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => removeLine(ln.id)}
                          disabled={lines.length <= 2}
                          aria-label={`${ac.removeLine} ${idx + 1}`}
                          className="flex h-10 w-full items-center justify-center text-n-700 hover:text-danger focus-visible:outline-2 focus-visible:-outline-offset-2! focus-visible:outline-gold-500 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <TrashIcon className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button variant="secondary" onClick={addLine} type="button">
              {ac.addLine}
            </Button>
            <p className="text-xs text-n-700">
              {es
                ? 'Enter pasa a la casilla que sigue por llenar y, al final del renglón, abre otro. Las flechas ↑ y ↓ cambian de renglón.'
                : 'Enter moves to the next cell to fill in and opens a new line at the end of the row. The ↑ and ↓ arrows change rows.'}
            </p>
          </div>
        </section>

        {amountIssueMessage && amountIssueMessage !== error && (
          <div role="alert"><Notice>{amountIssueMessage}</Notice></div>
        )}
        {error && <Notice alert>{error}</Notice>}

        <section
          aria-label={es ? 'Totales del asiento' : 'Entry totals'}
          className="sticky bottom-0 z-20 -mx-5 flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-n-900 bg-n-0 px-5 py-3 md:mx-0 md:px-0"
        >
          <dl className="flex flex-wrap gap-x-8 gap-y-1 text-sm">
            <div>
              <dt className="text-xs text-n-700">{es ? 'Total débitos' : 'Total debits'}</dt>
              <dd className="text-lg font-semibold tabular-nums text-n-1000">{formatPesos(totals.debit)}</dd>
            </div>
            <div>
              <dt className="text-xs text-n-700">{es ? 'Total créditos' : 'Total credits'}</dt>
              <dd className="text-lg font-semibold tabular-nums text-n-1000">{formatPesos(totals.credit)}</dd>
            </div>
          </dl>
          <p
            role="status"
            className={cn(
              'text-sm font-semibold tabular-nums',
              !hasAmounts ? 'text-n-700' : totals.isBalanced ? 'text-success' : 'text-danger',
            )}
          >
            {balanceText}
          </p>
          <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
            <Button
              type="button"
              variant="secondary"
              onClick={() => submit('draft')}
              loading={submitting === 'draft'}
              disabled={submitting !== null || amountIssues.length > 0}
            >
              {ac.saveDraft}
            </Button>
            <Button
              type="button"
              onClick={() => submit('posted')}
              loading={submitting === 'posted'}
              disabled={submitting !== null || amountIssues.length > 0}
            >
              {ac.post}
            </Button>
          </div>
        </section>
      </form>
      {/* Fuera del formulario: un diálogo con su propio formulario no puede ir anidado. */}
      <ThirdPartyDialog
        open={creating?.kind === 'thirdParty'}
        initialText={creating?.text}
        onClose={() => setCreating(null)}
        onSaved={(thirdParty) => {
          if (creating) updateLine(creating.lineId, { thirdParty });
          setCreating(null);
        }}
      />
      <CostCenterDialog
        open={creating?.kind === 'costCenter'}
        initialText={creating?.text}
        onClose={() => setCreating(null)}
        onSaved={(costCenter) => {
          if (creating) updateLine(creating.lineId, { costCenter });
          setCreating(null);
        }}
      />
    </>
  );
}
