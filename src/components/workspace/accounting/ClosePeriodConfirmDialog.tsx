'use client';

/**
 * ClosePeriodConfirmDialog — confirma el cierre de un periodo.
 *
 * Auditoría 2026-09 (contab-nomina-04):
 *   - Períodos 1-12 → `POST /api/accounting/periods/close`: marca el período
 *     como cerrado y bloquea nuevos asientos. NO genera asiento de cierre ni
 *     traslada resultados a patrimonio (antes el texto lo prometía).
 *   - Período 13 (cierre anual, 31-dic) → `POST /api/accounting/close/start`:
 *     corre el workflow durable (health check, asiento de cierre contra
 *     360505 / 361005, bloqueo y hash). El período debe estar ABIERTO para que
 *     el workflow pueda contabilizar el asiento de cierre.
 */

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { GlassModal } from '@/components/ui/GlassModal';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/design-system/components/Toast';

import { closeRequestFor } from './period-close';
import { periodName, type AccountingPeriod } from './periods';

interface Props {
  period: AccountingPeriod | null;
  onClose: () => void;
  onClosed?: () => void;
}

export function ClosePeriodConfirmDialog({ period, onClose, onClosed }: Props) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const pt = t.accounting.periods;

  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!period) {
    return (
      <GlassModal open={false} onClose={onClose}>
        {null}
      </GlassModal>
    );
  }

  const request = closeRequestFor(period);
  const annual = request.kind === 'annual_workflow';
  const periodText = periodName(period, language);

  async function handleClose() {
    if (!period || !confirmed) return;
    setSubmitting(true);
    try {
      const res = await fetch(request.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request.body),
      });
      const json = (await res.json().catch(() => ({}))) as {
        alreadyClosed?: boolean;
        status?: string;
        error?: unknown;
        message?: string;
      };
      if (res.ok) {
        if (annual) {
          toast(
            'success',
            res.status === 202
              ? pt.annualCloseStarted.replace('{year}', String(period.year))
              : pt.annualCloseAlreadyRunning,
            8000,
          );
        } else {
          toast(
            'success',
            json.alreadyClosed ? pt.alreadyClosed : pt.closed.replace('{period}', periodText),
          );
        }
        onClosed?.();
        return;
      }
      const code =
        typeof json.error === 'string'
          ? json.error
          : typeof json.message === 'string'
            ? json.message
            : 'close_failed';
      toast('error', `${pt.errorPrefix}: ${code.replace(/_/g, ' ')}`, 8000);
    } catch {
      toast('error', pt.networkError, 6000);
    } finally {
      setSubmitting(false);
      setConfirmed(false);
    }
  }

  function handleClose_() {
    if (submitting) return;
    setConfirmed(false);
    onClose();
  }

  return (
    <GlassModal
      open={!!period}
      onClose={handleClose_}
      title={annual ? pt.annualCloseTitle : pt.monthlyCloseTitle}
      description={
        annual
          ? pt.annualCloseDescription.replace('{year}', String(period.year))
          : pt.monthlyCloseDescription.replace('{period}', periodText)
      }
      size="lg"
      dismissOnBackdrop={!submitting}
      footer={
        <>
          <Button variant="secondary" onClick={handleClose_} disabled={submitting}>
            {pt.cancel}
          </Button>
          <Button variant="danger" onClick={handleClose} loading={submitting} disabled={!confirmed}>
            {submitting ? pt.running : annual ? pt.annualCloseRun : pt.closeRun}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 py-2 text-sm leading-body">
        <p className="text-n-800">{annual ? pt.annualCloseBody : pt.monthlyCloseBody}</p>
        <dl className="border-t border-n-200">
          <div className="flex justify-between gap-4 border-b border-n-200 py-2">
            <dt className="text-n-700">{pt.periodLabel}</dt>
            <dd className="font-medium text-n-1000">{periodText}</dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-n-200 py-2">
            <dt className="text-n-700">{pt.currentStatus}</dt>
            <dd className="font-medium text-n-1000">{t.accounting.periodStatus[period.status]}</dd>
          </div>
        </dl>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-md bg-notice px-4 py-3">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            disabled={submitting}
            className="mt-0.5 h-4 w-4 shrink-0 accent-gold-500"
          />
          <span className="text-n-1000">{annual ? pt.annualCloseConfirm : pt.monthlyCloseConfirm}</span>
        </label>
      </div>
    </GlassModal>
  );
}
