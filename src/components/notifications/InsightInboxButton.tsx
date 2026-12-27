'use client';

/** Campana de la cabecera: cuenta las alertas pendientes (al entrar y cada hora) y abre la bandeja. */

import { useCallback, useEffect, useState } from 'react';

import { BellIcon } from '@/components/ui/icons';
import { useLanguage } from '@/context/LanguageContext';
import { useVisibleInterval } from '@/hooks/useVisibleInterval';
import { cn } from '@/lib/utils';

import { InsightInbox } from './InsightInbox';

interface CountResponse {
  pendingTotal: number;
  pendingCritical: number;
}

/** Las alertas nacen en la revisión diaria: consultar más seguido sólo gasta base de datos. */
const REFRESH_MS = 60 * 60_000;

export function InsightInboxButton({ className }: { className?: string }) {
  const { t } = useLanguage();
  const ac = t.elite.alertCenter;
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState<CountResponse>({ pendingTotal: 0, pendingCritical: 0 });

  const fetchCounts = useCallback(async () => {
    try {
      const res = await fetch('/api/sentinel/alerts?countOnly=1', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as Partial<CountResponse>;
      setCounts({ pendingTotal: json.pendingTotal ?? 0, pendingCritical: json.pendingCritical ?? 0 });
    } catch {
      /* Sin respuesta no hay número que mostrar; la bandeja sí informa el error. */
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchCounts();
  }, [fetchCounts]);
  useVisibleInterval(fetchCounts, REFRESH_MS);

  const total = counts.pendingTotal;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={total > 0 ? ac.pendingLabel.replace('{n}', String(total)) : ac.title}
        className={cn(
          'relative inline-flex h-10 w-10 items-center justify-center rounded-md transition-colors',
          'text-n-700 hover:bg-n-100 hover:text-n-1000',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500',
          className,
        )}
      >
        <BellIcon size={18} aria-hidden="true" />
        {total > 0 && (
          <span
            aria-hidden="true"
            className={cn(
              'absolute left-[21px] top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-xs px-1',
              'text-2xs font-semibold leading-none tabular-nums',
              counts.pendingCritical > 0 ? 'bg-bar-bad text-white' : 'bg-bar-gold text-bar',
            )}
          >
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>
      <InsightInbox
        open={open}
        onClose={() => {
          setOpen(false);
          void fetchCounts();
        }}
      />
    </>
  );
}
