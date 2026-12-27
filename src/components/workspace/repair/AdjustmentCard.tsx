'use client';

// Un ajuste propuesto, aplicado o rechazado. No ejecuta nada: avisa al chat con
// `onConfirm` y `onReject`.

import { memo, useCallback, useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { Adjustment, RepairLanguage } from '@/lib/agents/repair/types';

// ─── Props ──────────────────────────────────────────────────────────────────

export interface AdjustmentCardProps {
  adjustment: Adjustment;
  /** Si el adjustment está 'proposed' y se proveen estos callbacks, se
   *  renderizan los botones inline. */
  onConfirm?: (id: string) => void;
  onReject?: (id: string) => void;
  /** Cuando el chat está cargando, los botones se deshabilitan. */
  disabled?: boolean;
  language: RepairLanguage;
}

// ─── i18n ───────────────────────────────────────────────────────────────────

const COPY = {
  es: {
    statusProposed: 'Propuesto',
    statusApplied: 'Aplicado',
    statusRejected: 'Rechazado',
    periodLabel: 'Periodo',
    confirm: 'Aplicar',
    reject: 'Rechazar',
    expand: 'Ver más',
    collapse: 'Ver menos',
    secondsAgo: (n: number) => `hace ${n} segundo${n === 1 ? '' : 's'}`,
    minutesAgo: (n: number) => `hace ${n} minuto${n === 1 ? '' : 's'}`,
    hoursAgo: (n: number) => `hace ${n} hora${n === 1 ? '' : 's'}`,
    justNow: 'hace un instante',
    ariaLabel: (status: string, code: string, formattedAmount: string) =>
      `Ajuste ${status} en cuenta ${code} por ${formattedAmount}`,
  },
  en: {
    statusProposed: 'Proposed',
    statusApplied: 'Applied',
    statusRejected: 'Rejected',
    periodLabel: 'Period',
    confirm: 'Apply',
    reject: 'Reject',
    expand: 'Show more',
    collapse: 'Show less',
    secondsAgo: (n: number) => `${n} second${n === 1 ? '' : 's'} ago`,
    minutesAgo: (n: number) => `${n} minute${n === 1 ? '' : 's'} ago`,
    hoursAgo: (n: number) => `${n} hour${n === 1 ? '' : 's'} ago`,
    justNow: 'just now',
    ariaLabel: (status: string, code: string, formattedAmount: string) =>
      `${status} adjustment on account ${code} for ${formattedAmount}`,
  },
} as const;

// ─── Helpers ────────────────────────────────────────────────────────────────

const RATIONALE_TRUNCATE = 200;

/**
 * Formatea un monto signed en pesos colombianos: "+$1.234.567,89" / "-$1.234.567,89".
 * Usa Intl con `signDisplay: 'always'`. Si el monto es 0 muestra "$0".
 */
function formatSignedPeso(amount: number, language: RepairLanguage): string {
  if (!Number.isFinite(amount) || amount === 0) {
    return language === 'en' ? '$0' : '$0';
  }
  const locale = language === 'en' ? 'en-US' : 'es-CO';
  // Intl.NumberFormat acepta signDisplay para forzar el "+".
  const fmt = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
    signDisplay: 'always',
  });
  // 'COP1.234' → reemplazamos a "$" para alinear con el resto del producto.
  return fmt.format(amount).replace(/COP\s?/i, '$').replace(/\s/g, '');
}

/** Formatea el timestamp ISO como "hace N s/m/h" o, si pasaron más, como fecha
 *  local corta. */
function formatRelativeTime(iso: string, language: RepairLanguage): string {
  const copy = COPY[language];
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const now = Date.now();
  const diffMs = Math.max(0, now - then);
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 5) return copy.justNow;
  if (diffSec < 60) return copy.secondsAgo(diffSec);
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return copy.minutesAgo(diffMin);
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return copy.hoursAgo(diffHr);
  return new Date(iso).toLocaleString(language === 'en' ? 'en-US' : 'es-CO');
}

// ─── Componente ─────────────────────────────────────────────────────────────

function AdjustmentCardImpl({
  adjustment,
  onConfirm,
  onReject,
  disabled = false,
  language,
}: AdjustmentCardProps) {
  const copy = COPY[language];
  const [expanded, setExpanded] = useState(false);

  const { id, accountCode, accountName, amount, rationale, status } = adjustment;
  const formattedAmount = formatSignedPeso(amount, language);

  const handleConfirm = useCallback(() => {
    if (disabled || !onConfirm) return;
    onConfirm(id);
  }, [disabled, onConfirm, id]);

  const handleReject = useCallback(() => {
    if (disabled || !onReject) return;
    onReject(id);
  }, [disabled, onReject, id]);

  const toggleExpand = useCallback(() => setExpanded((v) => !v), []);

  const statusLabel =
    status === 'proposed'
      ? copy.statusProposed
      : status === 'applied'
        ? copy.statusApplied
        : copy.statusRejected;

  const isLongRationale = rationale.length > RATIONALE_TRUNCATE;
  const visibleRationale =
    expanded || !isLongRationale
      ? rationale
      : `${rationale.slice(0, RATIONALE_TRUNCATE)}…`;

  const resolvedAt = status === 'applied' ? adjustment.appliedAt : status === 'rejected' ? adjustment.rejectedAt : null;

  return (
    <article
      aria-label={copy.ariaLabel(statusLabel, accountCode, formattedAmount)}
      className="border-b border-n-200 py-3 text-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 text-n-1000">
          <span className="tabular-nums">{accountCode}</span> {accountName}
          {/* Sin periodo, el ajuste va al periodo del informe. */}
          {adjustment.period && (
            <span className="block text-n-700">{copy.periodLabel} {adjustment.period}</span>
          )}
        </p>
        <p className="tabular-nums font-medium text-n-1000">{formattedAmount}</p>
      </div>

      <p className="mt-1 break-words leading-body text-n-700">
        {visibleRationale}
        {isLongRationale && (
          <button
            type="button"
            onClick={toggleExpand}
            className="ml-1 font-medium text-n-1000 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-gold-500"
            aria-expanded={expanded}
          >
            {expanded ? copy.collapse : copy.expand}
          </button>
        )}
      </p>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Badge
          variant="status"
          status={status === 'applied' ? 'success' : status === 'proposed' ? 'warning' : 'neutral'}
        >
          {statusLabel}
        </Badge>
        {resolvedAt && (
          <span className="text-xs text-n-600">{formatRelativeTime(resolvedAt, language)}</span>
        )}
        {status === 'proposed' && onConfirm && onReject && (
          <span className="ml-auto flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={handleConfirm}
              disabled={disabled}
              aria-label={`${copy.confirm} ${accountCode}`}
            >
              {copy.confirm}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={handleReject}
              disabled={disabled}
              aria-label={`${copy.reject} ${accountCode}`}
            >
              {copy.reject}
            </Button>
          </span>
        )}
      </div>
    </article>
  );
}

// memo: el padre re-renderiza con frecuencia (cada token SSE). Como las props
// son primitivas + el objeto adjustment cambia por identity solo cuando muta,
// memo evita re-renders innecesarios de cards estables.
export const AdjustmentCard = memo(AdjustmentCardImpl);

export default AdjustmentCard;
