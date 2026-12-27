'use client';

// Resultado de la última validación del balance con los ajustes aplicados.

import { memo } from 'react';
import { Badge } from '@/components/ui/Badge';
import type {
  RecheckValidationOutput,
  RepairLanguage,
} from '@/lib/agents/repair/types';

// ─── Props ──────────────────────────────────────────────────────────────────

export interface ValidationStatusStripProps {
  status: RecheckValidationOutput | null;
  language: RepairLanguage;
}

// ─── i18n ───────────────────────────────────────────────────────────────────

const COPY = {
  es: {
    okTitle: 'El balance cuadra',
    failTitle: 'El balance no cuadra',
    rowActivo: 'Activo',
    rowPasivo: 'Pasivo',
    rowPatrimonio: 'Patrimonio',
    rowEcuacionDiff: 'Diferencia (activo menos pasivo y patrimonio)',
    rowAppliedCount: 'Ajustes aplicados',
    pctSuffix: '%',
  },
  en: {
    okTitle: 'The trial balance balances',
    failTitle: 'The trial balance does not balance',
    rowActivo: 'Assets',
    rowPasivo: 'Liabilities',
    rowPatrimonio: 'Equity',
    rowEcuacionDiff: 'Difference (assets less liabilities and equity)',
    rowAppliedCount: 'Adjustments applied',
    pctSuffix: '%',
  },
} as const;

// ─── Helpers ────────────────────────────────────────────────────────────────

function formatPeso(amount: number, language: RepairLanguage): string {
  if (!Number.isFinite(amount)) return 'N/D';
  const locale = language === 'en' ? 'en-US' : 'es-CO';
  const fmt = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  });
  return fmt.format(amount).replace(/COP\s?/i, '$').replace(/\s/g, '');
}

function formatPct(pct: number, language: RepairLanguage): string {
  if (!Number.isFinite(pct)) return 'N/D';
  const locale = language === 'en' ? 'en-US' : 'es-CO';
  return `${pct.toLocaleString(locale, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  })}${COPY[language].pctSuffix}`;
}

// ─── Componente ─────────────────────────────────────────────────────────────

function ValidationStatusStripImpl({
  status,
  language,
}: ValidationStatusStripProps) {
  if (!status) return null;

  const copy = COPY[language];
  const ok = status.ok === true;
  const totals = status.controlTotals;

  return (
    <div role="status" aria-live="polite" className="border-t border-n-200 px-5 py-4 text-sm">
      <Badge variant="status" status={ok ? 'success' : 'danger'}>
        {ok ? copy.okTitle : copy.failTitle}
      </Badge>

      {!ok && status.errors?.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-n-1000">
          {status.errors.map((err, i) => (
            <li key={i} className="break-words">
              {err}
            </li>
          ))}
        </ul>
      )}

      <table className="tabla mt-3">
        <tbody>
          {(
            [
              [copy.rowActivo, formatPeso(totals.activo, language)],
              [copy.rowPasivo, formatPeso(totals.pasivo, language)],
              [copy.rowPatrimonio, formatPeso(totals.patrimonio, language)],
              [copy.rowAppliedCount, String(status.appliedAdjustmentsCount ?? 0)],
            ] as const
          ).map(([label, value]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td className="cifra">{value}</td>
            </tr>
          ))}
          <tr className="total">
            <th scope="row">{copy.rowEcuacionDiff}</th>
            <td className="cifra">
              {formatPeso(totals.ecuacionDiff, language)} ({formatPct(totals.ecuacionPct, language)})
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export const ValidationStatusStrip = memo(ValidationStatusStripImpl);

export default ValidationStatusStrip;
