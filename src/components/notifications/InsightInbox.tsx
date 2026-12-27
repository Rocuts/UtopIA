'use client';

/** Bandeja de alertas de la cabecera: las activas, con su acción, y el paso a la lista completa. */

import Link from 'next/link';

import { Button } from '@/components/ui/Button';
import { GlassModal } from '@/components/ui/GlassModal';
import { useLanguage } from '@/context/LanguageContext';

import { AlertList } from './AlertList';
import { useAlerts } from './useAlerts';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function InsightInbox({ open, onClose }: Props) {
  const { t } = useLanguage();
  const ac = t.elite.alertCenter;
  // Cerrada no consulta; cada apertura es una petición nueva.
  const { status, alerts, retry, act, busyId, actionFailed } = useAlerts(open);

  return (
    <GlassModal open={open} onClose={onClose} title={ac.title} size="lg">
      <div aria-live="polite">
        {status === 'loading' ? (
          <p className="py-6 text-sm text-n-700">{ac.loading}</p>
        ) : status === 'error' ? (
          <div className="py-2">
            <p role="alert" className="text-sm text-n-1000">
              {ac.error}
            </p>
            <Button variant="secondary" className="mt-4" onClick={retry}>
              {ac.retry}
            </Button>
          </div>
        ) : alerts.length === 0 ? (
          <div className="py-2 text-sm">
            <p className="font-semibold text-n-1000">{ac.empty}</p>
            <p className="mt-1 text-n-700">{ac.emptyBody}</p>
          </div>
        ) : (
          <div className="max-h-[60vh] overflow-y-auto pr-2" data-lenis-prevent>
            <AlertList alerts={alerts} onAction={act} busyId={busyId} onNavigate={onClose} />
          </div>
        )}
        {actionFailed && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {ac.actionError}
          </p>
        )}
      </div>

      {/* Única entrada de navegación a la ruta desde la cabecera. */}
      <p className="mt-6">
        <Link
          href="/workspace/alertas"
          onClick={onClose}
          className="rounded-xs text-sm font-medium text-n-1000 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500"
        >
          {ac.seeAll}
        </Link>
      </p>
    </GlassModal>
  );
}
