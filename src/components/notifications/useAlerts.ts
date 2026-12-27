'use client';

import { useMemo, useState } from 'react';

import { useAsyncResource } from '@/hooks/useAsyncResource';

import { fetchActiveAlerts, updateAlert, type AlertAction, type AlertItem } from './alerts';

const NONE: AlertItem[] = [];

/** Alertas activas y sus acciones. Con `enabled = false` no consulta. */
export function useAlerts(enabled = true) {
  const load = useMemo(() => (enabled ? (signal: AbortSignal) => fetchActiveAlerts(signal) : null), [enabled]);
  const { data, error, loading, reload } = useAsyncResource(load);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionFailed, setActionFailed] = useState(false);

  async function act(id: string, action: AlertAction) {
    setBusyId(id);
    setActionFailed(false);
    try {
      await updateAlert(id, action);
      await reload({ silent: true });
    } catch {
      setActionFailed(true);
    } finally {
      setBusyId(null);
    }
  }

  return {
    status: (loading ? 'loading' : error ? 'error' : 'ready') as 'loading' | 'error' | 'ready',
    alerts: data ?? NONE,
    retry: () => void reload(),
    act: (id: string, action: AlertAction) => void act(id, action),
    busyId,
    actionFailed,
  };
}
