'use client';

/**
 * /workspace/alertas — alertas de la empresa.
 *
 * Re-auditoría e2e-niif-15 (2026-09): carga las alertas registradas desde
 * `/api/sentinel/alerts` (la misma fuente de la bandeja de la cabecera) y, sin
 * datos, muestra un estado vacío o de error. Nunca alertas ni cifras de relleno.
 */

import { useState } from 'react';

import { EmailSubscriptions } from '@/components/notifications/EmailSubscriptions';
import { useAlerts } from '@/components/notifications/useAlerts';

import { AlertCenterView, type AlertCenterFilter } from './AlertCenterView';

export default function AlertasPage() {
  const [filter, setFilter] = useState<AlertCenterFilter>('todas');
  const { status, alerts, retry, act, busyId, actionFailed } = useAlerts();

  return (
    <AlertCenterView
      status={status}
      alerts={alerts}
      filter={filter}
      onFilter={setFilter}
      onRetry={retry}
      onAction={act}
      busyId={busyId}
      actionFailed={actionFailed}
      subscriptions={<EmailSubscriptions />}
    />
  );
}
