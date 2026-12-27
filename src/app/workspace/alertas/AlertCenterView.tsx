'use client';

/**
 * AlertCenterView — lista de alertas por gravedad y fecha (sin fetch).
 *
 * Sólo pinta las alertas registradas que carga la página. Las suscripciones no
 * persistían (e2e-niif-15): siguen rotuladas «Módulo en preparación».
 */

import { AlertList } from '@/components/notifications/AlertList';
import type { AlertAction, AlertItem } from '@/components/notifications/alerts';
import { Button } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLanguage } from '@/context/LanguageContext';
import type { PillarId } from '@/lib/pillars/types';
import { cn } from '@/lib/utils';

export type AlertCenterFilter = 'todas' | PillarId;

export interface AlertCenterViewProps {
  status: 'loading' | 'ready' | 'error';
  /** Ordenadas por gravedad y fecha. */
  alerts: AlertItem[];
  filter: AlertCenterFilter;
  onFilter: (f: AlertCenterFilter) => void;
  onRetry?: () => void;
  onAction?: (id: string, action: AlertAction) => void;
  busyId?: string | null;
  actionFailed?: boolean;
}

const FILTERS: AlertCenterFilter[] = ['todas', 'escudo', 'verdad', 'valor', 'futuro'];

export function AlertCenterView({
  status,
  alerts,
  filter,
  onFilter,
  onRetry,
  onAction,
  busyId,
  actionFailed,
}: AlertCenterViewProps) {
  const { t } = useLanguage();
  const ac = t.elite.alertCenter;
  const visible = filter === 'todas' ? alerts : alerts.filter((a) => a.pillar === filter);

  return (
    <div className="mx-auto max-w-[1240px] px-5 pt-8 pb-20 md:px-9">
      <SectionHeader titleAs="h1" title={ac.title} subtitle={ac.subtitle} />

      <section aria-live="polite" className="mt-10">
        {status === 'loading' ? (
          <div role="status">
            <span className="sr-only">{ac.loading}</span>
            {[0, 1, 2].map((i) => (
              <div key={i} className="mb-3 h-16 animate-pulse rounded-xs bg-n-100" />
            ))}
          </div>
        ) : status === 'error' ? (
          <div className="max-w-2xl border-t border-n-900 pt-6">
            <p role="alert" className="text-md text-n-1000">
              {ac.error}
            </p>
            {onRetry && (
              <Button className="mt-5" onClick={onRetry}>
                {ac.retry}
              </Button>
            )}
          </div>
        ) : alerts.length === 0 ? (
          <div className="max-w-2xl border-t border-n-900 pt-6">
            <h2 className="font-heading text-xl text-n-1000">{ac.empty}</h2>
            <p className="mt-2 text-md leading-body text-n-700">{ac.emptyBody}</p>
          </div>
        ) : (
          <>
            <div role="group" aria-label={ac.filterLabel} className="mb-5 flex flex-wrap gap-2">
              {FILTERS.map((key) => {
                const active = filter === key;
                const count = key === 'todas' ? alerts.length : alerts.filter((a) => a.pillar === key).length;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onFilter(key)}
                    aria-pressed={active}
                    className={cn(
                      'inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors max-md:h-10',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 focus-visible:ring-offset-2 focus-visible:ring-offset-n-0',
                      active
                        ? 'border-n-900 bg-selected text-n-1000'
                        : 'border-n-300 text-n-700 hover:border-n-700 hover:text-n-1000',
                    )}
                  >
                    {ac.filters[key]}
                    <span className="tabular-nums">{count}</span>
                  </button>
                );
              })}
            </div>
            {actionFailed && (
              <p role="alert" className="mb-4 text-sm text-danger">
                {ac.actionError}
              </p>
            )}
            {visible.length === 0 ? (
              <p className="border-t border-n-200 pt-4 text-sm text-n-700">{ac.emptyFilter}</p>
            ) : (
              <AlertList alerts={visible} onAction={onAction} busyId={busyId} />
            )}
          </>
        )}
      </section>

      <section className="mt-14 max-w-2xl" data-module-status="in-preparation">
        <h2 className="font-heading text-xl text-n-1000">{ac.subscriptionsTitle}</h2>
        <p className="mt-2 text-sm text-n-700">
          {t.elite.dataStatus.moduleInPreparation}. {ac.subscriptionsBody}
        </p>
      </section>
    </div>
  );
}
