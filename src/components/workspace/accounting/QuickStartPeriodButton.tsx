'use client';

/**
 * Estado sin periodos: dice que hace falta uno y abre el del mes en curso.
 *
 * Si el servidor responde 409/422 («ya existe») se da por resuelto y se avisa
 * al padre igual, para que vuelva a cargar la lista.
 */

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/design-system/components/Toast';
import { periodName, type AccountingPeriod } from './periods';

export interface QuickStartPeriodButtonProps {
  year: number;
  month: number;
  onPeriodOpened?: (period: AccountingPeriod | null) => void;
}

export function QuickStartPeriodButton({ year, month, onPeriodOpened }: QuickStartPeriodButtonProps) {
  const { language } = useLanguage();
  const { toast } = useToast();
  const es = language === 'es';
  const name = periodName({ year, month }, language);
  const [submitting, setSubmitting] = useState(false);

  async function handleClick() {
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
        toast('success', es ? `${name} quedó abierto` : `${name} is open`);
        onPeriodOpened?.(json.period);
        return;
      }
      if (res.status === 409 || res.status === 422) {
        toast('info', es ? `${name} ya existía` : `${name} already existed`);
        onPeriodOpened?.(null);
        return;
      }
      toast(
        'error',
        es ? 'No se pudo abrir el periodo. Vuelva a intentar.' : 'The period could not be opened. Try again.',
        6000,
      );
    } catch {
      toast('error', es ? 'Sin conexión con el servidor. Vuelva a intentar.' : 'No connection to the server. Try again.', 6000);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-2xl" data-testid="quick-start-card">
      <h2 className="font-heading text-xl text-n-1000">
        {es ? 'Falta abrir un periodo' : 'A period must be opened first'}
      </h2>
      <p className="mt-2 text-md leading-body text-n-700">
        {es
          ? 'Todo asiento pertenece a un periodo y este año no hay ninguno creado. Abra el del mes en curso para empezar a registrar.'
          : 'Every entry belongs to a period and none has been created this year. Open the current month to start recording.'}
      </p>
      <Button className="mt-4" onClick={handleClick} loading={submitting}>
        {es ? `Abrir ${name.toLowerCase()}` : `Open ${name}`}
      </Button>
    </div>
  );
}
