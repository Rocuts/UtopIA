'use client';

/**
 * OpenPeriodModal — Crea un nuevo `accounting_period` con status='open'.
 *
 * El server (POST /api/accounting/periods) ya valida overlap mediante el
 * unique index `(workspaceId, year, month)`. Aquí hacemos pre-flight check
 * client-side para feedback inmediato si el usuario selecciona un mes que
 * ya existe en el mismo año (evita roundtrip).
 */

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { GlassModal } from '@/components/ui/GlassModal';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/design-system/components/Toast';

import { periodMonthLabel, periodMonthOptions } from './period-close';
import type { AccountingPeriod } from './periods';
import { controlClass, Field, Notice } from './ui';

interface Props {
  open: boolean;
  onClose: () => void;
  existingPeriods: AccountingPeriod[];
  defaultYear: number;
  onPeriodOpened?: (period: AccountingPeriod) => void;
}

export function OpenPeriodModal({
  open,
  onClose,
  existingPeriods,
  defaultYear,
  onPeriodOpened,
}: Props) {
  const { language } = useLanguage();
  const { toast } = useToast();
  const isEs = language === 'es';
  // Meses 1-12 + período 13 (cierre anual, 31-dic). Auditoría contab-nomina-04.
  const monthOptions = periodMonthOptions(isEs ? 'es' : 'en');
  const monthName = (m: number) => periodMonthLabel(m, isEs ? 'es' : 'en');

  // Estable entre renders.
  const now = useMemo(() => new Date(), []);
  const [year, setYear] = useState<number>(defaultYear);
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [submitting, setSubmitting] = useState(false);

  // Al abrir, el formulario vuelve a los valores por defecto. Se ajusta en el
  // render de la transición: nunca se pinta la selección de la vez anterior.
  const openKey = open ? defaultYear : null;
  const [lastOpenKey, setLastOpenKey] = useState<number | null>(null);
  if (openKey !== lastOpenKey) {
    setLastOpenKey(openKey);
    if (openKey !== null) {
      setYear(openKey);
      setMonth(now.getMonth() + 1);
      setSubmitting(false);
    }
  }

  const yearOptions = useMemo(() => {
    const cy = now.getFullYear();
    const out: number[] = [];
    for (let y = cy - 2; y <= cy + 1; y += 1) out.push(y);
    return out;
  }, [now]);

  const overlap = useMemo(
    () => existingPeriods.some((p) => p.year === year && p.month === month),
    [existingPeriods, year, month],
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (overlap) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/accounting/periods', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year, month }),
      });
      const json = (await res.json().catch(() => ({}))) as
        | { ok: true; period: AccountingPeriod }
        | { error: string };
      if (res.status === 201 && 'period' in json) {
        toast(
          'success',
          isEs
            ? `${monthName(month)} de ${year} quedó abierto`
            : `${monthName(month)} ${year} is open`,
        );
        onPeriodOpened?.(json.period);
        return;
      }
      // Conflict (overlap on server side, e.g. race condition)
      if (res.status === 409 || res.status === 422) {
        toast(
          'error',
          isEs
            ? `Ya existe un periodo en ${monthName(month)} ${year}`
            : `A period already exists for ${monthName(month)} ${year}`,
          6000,
        );
        return;
      }
      const err = 'error' in json ? json.error : 'unknown_error';
      toast('error', `Error: ${err}`, 6000);
    } catch {
      toast('error', isEs ? 'Sin conexión con el servidor. Vuelva a intentar.' : 'No connection to the server. Try again.', 6000);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      title={isEs ? 'Abrir nuevo periodo' : 'Open new period'}
      description={
        isEs
          ? 'Elija el mes y el año. No puede haber dos periodos del mismo mes.'
          : 'Choose the month and year. A month can only have one period.'
      }
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {isEs ? 'Cancelar' : 'Cancel'}
          </Button>
          <Button type="submit" form="open-period-form" loading={submitting} disabled={overlap}>
            {isEs ? 'Abrir periodo' : 'Open period'}
          </Button>
        </>
      }
    >
      <form id="open-period-form" onSubmit={handleSubmit} className="flex flex-col gap-4 py-2">
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
          <Field label={isEs ? 'Mes' : 'Month'} htmlFor="open-period-month">
            <select
              id="open-period-month"
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              disabled={submitting}
              className={controlClass}
              data-testid="month-select"
            >
              {monthOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </Field>
          <Field label={isEs ? 'Año' : 'Year'} htmlFor="open-period-year">
            <select
              id="open-period-year"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              disabled={submitting}
              className={controlClass}
              data-testid="year-select"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </Field>
        </div>
        {overlap && (
          <Notice alert>
            {isEs
              ? `Ya existe un periodo en ${monthName(month)} de ${year}.`
              : `A period already exists for ${monthName(month)} ${year}.`}
          </Notice>
        )}
      </form>
    </GlassModal>
  );
}
