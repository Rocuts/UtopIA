'use client';

import Link from 'next/link';

import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';
import type { InsightSeverity } from '@/lib/notifications/insight-types';

import { hallazgoLegible, recommendedLink, type AlertAction, type AlertItem } from './alerts';

const SEVERITY_INK: Record<InsightSeverity, string> = {
  critico: 'font-semibold text-danger',
  advertencia: 'font-semibold text-warning',
  informativo: 'text-n-700',
};

const ACTION =
  'inline-flex items-center rounded-xs text-sm font-medium underline underline-offset-4 max-md:min-h-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500 disabled:cursor-not-allowed disabled:text-n-600';

function formatDate(iso: string | null | undefined, language: 'es' | 'en'): string {
  const d = new Date(iso ?? '');
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(language === 'es' ? 'es-CO' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export interface AlertListProps {
  /** Ya ordenadas por gravedad y fecha. */
  alerts: AlertItem[];
  /** Sin manejador, la lista sólo se lee. */
  onAction?: (id: string, action: AlertAction) => void;
  busyId?: string | null;
  /** Al salir hacia otra pantalla (la bandeja se cierra). */
  onNavigate?: () => void;
}

/** Alertas con lo que pasó, la fecha y qué se puede hacer con cada una. */
export function AlertList({ alerts, onAction, busyId, onNavigate }: AlertListProps) {
  const { t, language } = useLanguage();
  const ac = t.elite.alertCenter;
  const fiscal = t.elite.areas.escudo.fiscalAnchor.alertas as Readonly<Record<string, string | undefined>>;

  return (
    <ul className="divide-y divide-n-200 border-y border-n-200">
      {alerts.map((a) => {
        const finding = hallazgoLegible(a, fiscal);
        const impact = hallazgoLegible({ hallazgo: a.impacto }, {});
        const link = recommendedLink(a);
        const until = a.status === 'snoozed' ? formatDate(a.snoozedUntil, language) : '';
        return (
          <li key={a.id} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
            <p className={cn('text-sm', SEVERITY_INK[a.severity])}>{ac.severity[a.severity]}</p>
            <div className="min-w-0">
              <h3 className="text-md font-semibold text-n-1000">{a.subject}</h3>
              {finding && <p className="mt-1 max-w-3xl text-sm text-n-700">{finding}</p>}
              {impact && <p className="mt-1 max-w-3xl text-sm text-n-700">{impact}</p>}
              <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs text-n-700">
                <div>
                  <dt className="sr-only">{ac.topic}</dt>
                  <dd>{ac.filters[a.pillar]}</dd>
                </div>
                <div>
                  <dt className="sr-only">{ac.date}</dt>
                  <dd>
                    <time dateTime={a.createdAt}>{formatDate(a.createdAt, language)}</time>
                  </dd>
                </div>
                <div>
                  <dt className="sr-only">{ac.state}</dt>
                  <dd>{until ? ac.snoozedUntil.replace('{date}', until) : ac.status[a.status]}</dd>
                </div>
              </dl>
              {(link || onAction) && (
                <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1">
                  {link && (
                    <Link href={link.href} onClick={onNavigate} className={cn(ACTION, 'text-n-1000')}>
                      {link.label}
                    </Link>
                  )}
                  {onAction && a.status !== 'resolved' && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === a.id}
                        onClick={() => onAction(a.id, 'resolve')}
                        className={cn(ACTION, 'text-n-700 hover:text-n-1000')}
                      >
                        {ac.actions.resolve}
                        <span className="sr-only">: {a.subject}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === a.id}
                        onClick={() => onAction(a.id, a.status === 'snoozed' ? 'unsnooze' : 'snooze')}
                        className={cn(ACTION, 'text-n-700 hover:text-n-1000')}
                      >
                        {a.status === 'snoozed' ? ac.actions.unsnooze : ac.actions.snooze}
                        <span className="sr-only">: {a.subject}</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
