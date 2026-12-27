'use client';

// ---------------------------------------------------------------------------
// ReconciliationView — vista principal de conciliación bancaria (WS3).
//
// Exports:
//   ConciliacionClientShell  — usado por el page.tsx (carga cuentas, sidebar)
//   ReconciliationView        — panel de detalle para una cuenta seleccionada
// ---------------------------------------------------------------------------

import Link from 'next/link';
import { useCallback, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Building2,
  CheckCircle2,
  AlertCircle,
  Clock,
  Upload,
  Loader2,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import type { BankAccountRow } from '@/lib/accounting/banking/types';
import type { ReconciliationStatus } from '@/lib/accounting/banking/types';
import type { AccountingPeriodRow } from '@/lib/db/schema';
import { BankAccountForm, type BankAccountFormData } from './BankAccountForm';
import { ImportStatementDialog } from './ImportStatementDialog';
import { diffColor, isNotReconcilable } from './recon-display';

// ---------------------------------------------------------------------------
// Helpers de formato
// ---------------------------------------------------------------------------

const COP = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});

function formatCOP(value: string | null | undefined): string {
  if (value == null) return '—';
  const n = Number(value);
  if (Number.isNaN(n)) return '—';
  return COP.format(n);
}

const STATUS_CONFIG: Record<
  ReconciliationStatus['status'],
  { label: string; color: string; icon: typeof CheckCircle2 }
> = {
  balanced: {
    label: 'Conciliado',
    color: 'bg-success/10 text-n-900 border-success/40',
    icon: CheckCircle2,
  },
  reviewed: {
    label: 'Revisado',
    color: 'bg-info/10 text-n-900 border-info/40',
    icon: CheckCircle2,
  },
  open: {
    label: 'Pendiente',
    color: 'bg-gold-500/10 text-gold-700 border-gold-500/20',
    icon: Clock,
  },
};

// ---------------------------------------------------------------------------
// ReconciliationView — panel de detalle
// ---------------------------------------------------------------------------

interface ReconciliationViewProps {
  bankAccount: BankAccountRow;
  periodId: string;
  onRefreshNeeded?: () => void;
}

async function fetchStatus(
  bankAccountId: string,
  periodId: string,
  signal: AbortSignal,
): Promise<ReconciliationStatus | null> {
  const res = await fetch(
    `/api/accounting/banking/status?periodId=${encodeURIComponent(periodId)}`,
    { signal },
  );
  if (!res.ok) throw new Error(`Error ${res.status} al cargar estado de conciliación.`);
  const data = (await res.json()) as ReconciliationStatus[];
  return Array.isArray(data) ? (data.find((s) => s.bankAccountId === bankAccountId) ?? null) : null;
}

export function ReconciliationView({
  bankAccount,
  periodId,
  onRefreshNeeded,
}: ReconciliationViewProps) {
  const { t } = useLanguage();
  const rt = t.accounting.reconciliation;
  const [reconciling, setReconciling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const load = useCallback(
    (signal: AbortSignal) => fetchStatus(bankAccount.id, periodId, signal),
    [bankAccount.id, periodId],
  );
  const { data, loading, error: loadError, reload } = useAsyncResource(load);
  const status = data ?? null;
  const error =
    actionError ??
    (loadError ? ((loadError as Error).message ?? 'Error desconocido.') : null);

  async function handleReconcile() {
    setReconciling(true);
    setActionError(null);
    try {
      const res = await fetch('/api/accounting/banking/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ periodId, bankAccountId: bankAccount.id }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message ?? `Error ${res.status} al reconciliar.`);
      }
      await reload();
      onRefreshNeeded?.();
    } catch (err) {
      setActionError((err as Error).message ?? 'Error al ejecutar la conciliación.');
    } finally {
      setReconciling(false);
    }
  }

  const cfg = status ? STATUS_CONFIG[status.status] : null;
  const StatusIcon = cfg?.icon ?? Clock;

  return (
    <div className="space-y-5">
      {/* ── Cabecera cuenta ─────────────────────────────────────────────── */}
      <div className="rounded-xl border border-n-200 bg-n-50 px-6 py-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-mono uppercase tracking-widest text-n-700">
              Cuenta bancaria
            </p>
            <p className="mt-0.5 text-lg font-semibold text-n-1000 leading-tight">
              {bankAccount.bankName}
            </p>
            <p className="text-sm text-n-700 font-mono">{bankAccount.accountNumber}</p>
            {bankAccount.holderName && (
              <p className="text-xs text-n-600 mt-0.5">{bankAccount.holderName}</p>
            )}
          </div>
          {cfg && (
            <span
              className={cn(
                'inline-flex items-center gap-1.5 self-start sm:self-auto rounded-full border px-3 py-1 text-xs font-medium',
                cfg.color,
              )}
            >
              <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {cfg.label}
            </span>
          )}
        </div>
      </div>

      {/* ── Error banner ─────────────────────────────────────────────────── */}
      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-xs text-danger">
          <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* ── Tiles de estado ──────────────────────────────────────────────── */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl bg-n-200"
            />
          ))}
        </div>
      ) : status ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Saldo libro mayor */}
            <div className="rounded-xl border border-n-200 bg-n-50 px-5 py-4">
              <p className="text-xs text-n-700 uppercase tracking-widest font-mono">
                Saldo libro mayor
              </p>
              <p className="mt-2 text-2xl font-semibold text-n-1000 tabular-nums">
                {formatCOP(status.ledgerBalanceCop)}
              </p>
            </div>
            {/* Saldo banco */}
            <div className="rounded-xl border border-n-200 bg-n-50 px-5 py-4">
              <p className="text-xs text-n-700 uppercase tracking-widest font-mono">
                Saldo extracto
              </p>
              <p className="mt-2 text-2xl font-semibold text-n-1000 tabular-nums">
                {formatCOP(status.bankBalanceCop)}
              </p>
              {status.lastStatementDate && (
                <p className="mt-1 text-xs text-n-600">
                  Corte:{' '}
                  {new Date(status.lastStatementDate).toLocaleDateString('es-CO', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </p>
              )}
            </div>
            {/* Diferencia */}
            <div className="rounded-xl border border-n-200 bg-n-50 px-5 py-4">
              <p className="text-xs text-n-700 uppercase tracking-widest font-mono">
                Diferencia
              </p>
              <p
                className={cn(
                  'mt-2 text-2xl font-semibold tabular-nums',
                  diffColor(status.blocking, status.differenceCop),
                )}
              >
                {isNotReconcilable(status) ? rt.notAvailable : formatCOP(status.differenceCop)}
              </p>
              {isNotReconcilable(status) && (
                <div role="status" className="mt-1 space-y-0.5">
                  <p className="text-xs text-danger font-semibold">{rt.notReconcilable}</p>
                  {status.reason && (
                    <p className="text-xs text-n-700">
                      {rt.reason}: {status.reason}
                    </p>
                  )}
                </div>
              )}
              {status.blocking && (
                <p className="mt-1 text-xs text-danger font-medium">
                  Bloqueante — cierre suspendido
                </p>
              )}
            </div>
          </div>

          {/* Match summary */}
          <p className="text-sm text-n-700">
            <span className="font-medium text-n-800">{status.matchedCount}</span>{' '}
            transacciones conciliadas ·{' '}
            <span
              className={cn(
                'font-medium',
                status.unmatchedCount > 0 ? 'text-gold-700' : 'text-n-800',
              )}
            >
              {status.unmatchedCount}
            </span>{' '}
            pendientes de conciliación
          </p>
        </>
      ) : (
        <div className="rounded-xl border border-n-200 bg-n-50 py-10 text-center">
          <p className="text-sm text-n-700">
            Sin estado de conciliación para este período. Importa el extracto
            para comenzar.
          </p>
        </div>
      )}

      {/* ── Fila de acciones ─────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-3">
        <button
          onClick={() => setImportOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-gold-500/10 px-4 py-2.5 text-sm font-medium text-gold-700 transition hover:bg-gold-500/20 border border-gold-500/20"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          Importar extracto
        </button>

        <button
          onClick={() => void handleReconcile()}
          disabled={reconciling || loading}
          className={cn(
            'inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition',
            'bg-n-0 text-n-800 hover:bg-n-200 border border-n-300',
            'disabled:opacity-50 disabled:cursor-not-allowed',
          )}
        >
          {reconciling ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          )}
          {reconciling ? 'Reconciliando…' : 'Reconciliar automáticamente'}
        </button>
      </div>

      {/* ── Dialog importación ───────────────────────────────────────────── */}
      <ImportStatementDialog
        bankAccount={bankAccount}
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          setImportOpen(false);
          setActionError(null);
          void reload();
          onRefreshNeeded?.();
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// ConciliacionClientShell — orquestador con sidebar de cuentas
// ---------------------------------------------------------------------------

const MONTH_NAMES = [
  '', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

async function fetchAccounts(signal: AbortSignal): Promise<BankAccountRow[]> {
  const res = await fetch('/api/accounting/banking/accounts', { signal });
  if (!res.ok) throw new Error(`Error ${res.status} al cargar cuentas.`);
  const data = (await res.json()) as BankAccountRow[];
  return Array.isArray(data) ? data : [];
}

/** Silencioso ante fallos: los períodos son opcionales en el render inicial. */
async function fetchPeriods(signal: AbortSignal): Promise<AccountingPeriodRow[]> {
  try {
    const year = new Date().getFullYear();
    const res = await fetch(`/api/accounting/periods?year=${year}`, { signal });
    if (!res.ok) return [];
    const data = (await res.json()) as { periods: AccountingPeriodRow[] };
    return data.periods ?? [];
  } catch {
    return [];
  }
}

export function ConciliacionClientShell() {
  const accountsRes = useAsyncResource(fetchAccounts);
  const periodsRes = useAsyncResource(fetchPeriods);
  const accounts = accountsRes.data ?? [];
  const periods = periodsRes.data ?? [];
  const fetchError = accountsRes.error
    ? ((accountsRes.error as Error).message ?? 'Error al cargar cuentas bancarias.')
    : null;

  // Elección explícita del usuario; `null` = la opción por defecto.
  const [pickedAccountId, setPickedAccountId] = useState<string | null>(null);
  const [pickedPeriodId, setPickedPeriodId] = useState<string | null>(null);
  const selectedAccount = accounts.find((a) => a.id === pickedAccountId) ?? accounts[0] ?? null;
  // Por defecto, el período abierto más reciente o, si no hay, el último.
  const defaultPeriod = periods.filter((p) => p.status === 'open').at(-1) ?? periods.at(-1);
  const selectedPeriodId = pickedPeriodId ?? defaultPeriod?.id ?? '';

  const [showAddForm, setShowAddForm] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);

  async function handleSaveAccount(data: BankAccountFormData) {
    setSavingAccount(true);
    try {
      const res = await fetch('/api/accounting/banking/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
        throw new Error(body.message ?? body.error ?? `Error ${res.status}`);
      }
    } finally {
      // También si falla: el formulario sigue abierto y debe poder reintentarse.
      setSavingAccount(false);
    }
    setShowAddForm(false);
    setPickedAccountId(null); // vuelve a la selección por defecto
    await accountsRes.reload();
  }

  // ── Render ──────────────────────────────────────────────────────────────

  if (accountsRes.loading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6">
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-n-200" />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-xl bg-n-200" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6 items-start">
      {/* ── Sidebar izquierdo ── */}
      <aside className="rounded-xl border border-n-200 bg-n-50 p-4">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-n-700 font-mono">
            Cuentas
          </h2>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            title={showAddForm ? 'Cancelar' : 'Agregar cuenta'}
            aria-label={showAddForm ? 'Cancelar' : 'Agregar cuenta'}
            aria-expanded={showAddForm}
            className="rounded-lg p-1 text-n-700 hover:bg-n-100 hover:text-n-1000 transition"
          >
            {showAddForm ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {fetchError && (
          <p role="alert" className="mb-3 text-xs text-danger rounded-lg border border-danger/30 bg-danger/10 px-2 py-1.5">
            {fetchError}
          </p>
        )}

        {showAddForm ? (
          <div className="mb-4">
            <BankAccountForm
              onSave={handleSaveAccount}
              onCancel={() => setShowAddForm(false)}
              loading={savingAccount}
            />
          </div>
        ) : accounts.length === 0 ? (
          <div className="text-center py-6">
            <Building2 className="h-8 w-8 text-n-600 mx-auto mb-3" aria-hidden="true" />
            <p className="text-xs text-n-700 mb-3">
              Agrega tu primera cuenta bancaria para comenzar la conciliación.
            </p>
            <button
              onClick={() => setShowAddForm(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gold-500/10 px-3 py-1.5 text-xs font-medium text-gold-700 hover:bg-gold-500/20 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar cuenta
            </button>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {accounts.map((acc) => (
              <li key={acc.id}>
                <button
                  type="button"
                  aria-pressed={selectedAccount?.id === acc.id}
                  onClick={() => setPickedAccountId(acc.id)}
                  className={cn(
                    'w-full text-left rounded-lg px-3 py-2.5 transition',
                    selectedAccount?.id === acc.id
                      ? 'bg-gold-500/10 border border-gold-500/20'
                      : 'hover:bg-n-100 border border-transparent',
                  )}
                >
                  <p
                    className={cn(
                      'text-sm font-medium truncate',
                      selectedAccount?.id === acc.id ? 'text-gold-700' : 'text-n-800',
                    )}
                  >
                    {acc.bankName}
                  </p>
                  <p className="text-xs text-n-700 font-mono truncate mt-0.5">
                    {acc.accountNumber}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      {/* ── Panel principal (el <main> de la página es el del shell) ── */}
      <div className="min-w-0">
        {/* Selector de período */}
        {periods.length > 0 && (
          <div className="mb-5 flex items-center gap-3">
            <label
              htmlFor="period-select"
              className="text-xs text-n-700 uppercase tracking-widest font-mono shrink-0"
            >
              Período
            </label>
            <select
              id="period-select"
              value={selectedPeriodId}
              onChange={(e) => setPickedPeriodId(e.target.value)}
              className="rounded-lg border border-n-300 bg-n-0 px-3 py-1.5 text-sm text-n-1000 focus:outline-none focus:ring-2 focus:ring-gold-500/40"
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {MONTH_NAMES[p.month]} {p.year}
                  {p.status === 'open' ? ' (abierto)' : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {selectedAccount && selectedPeriodId ? (
          <ReconciliationView
            key={`${selectedAccount.id}-${selectedPeriodId}`}
            bankAccount={selectedAccount}
            periodId={selectedPeriodId}
            // Silencioso: la lista se refresca sin desmontar el panel (que
            // perdería el foco y el resultado recién mostrado).
            onRefreshNeeded={() => void accountsRes.reload({ silent: true })}
          />
        ) : selectedAccount && !selectedPeriodId ? (
          <div className="rounded-xl border border-n-200 bg-n-50 py-16 text-center">
            <p className="text-sm text-n-700">
              No hay períodos contables registrados.{' '}
              <Link
                href="/workspace/contabilidad"
                className="text-gold-700 underline underline-offset-2 hover:text-n-1000"
              >
                Crea un período
              </Link>{' '}
              para comenzar la conciliación.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-n-200 bg-n-50 py-20 text-center">
            <Building2 className="h-10 w-10 text-n-600 mx-auto mb-4" aria-hidden="true" />
            <p className="text-sm text-n-700">
              Selecciona una cuenta bancaria para ver su estado de conciliación.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
