'use client';

/**
 * useSyncStatus — estado de conexión + cola offline de Contabilidad Pyme.
 *
 * Devuelve:
 *  - isOnline: bool (navigator.onLine actualizado en tiempo real)
 *  - pending: número de entradas pendientes de sync
 *  - syncing: bool durante la sincronización activa
 *  - sync(): dispara sync manual
 *  - label: string listo para mostrar al usuario
 */

import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { countPending } from '@/lib/pyme/localDB';
import { syncPendingEntries } from '@/lib/pyme/syncService';

export function useSyncStatus() {
  const isOnline = useOnlineStatus();
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refreshPending = useCallback(
    () =>
      countPending().then(setPending, () => {
        /* idb not available (SSR) */
      }),
    [],
  );

  const sync = useCallback(async () => {
    if (!navigator.onLine || syncing) return;
    setSyncing(true);
    try {
      await syncPendingEntries();
      await refreshPending();
    } finally {
      setSyncing(false);
    }
  }, [syncing, refreshPending]);

  useEffect(() => {
    void refreshPending();
  }, [refreshPending]);

  // Al recuperar la señal, sincroniza. Lee siempre el `sync` vigente: antes se
  // capturaba el del primer render y, si la página abría sin señal, la
  // reconexión nunca disparaba el envío.
  const onReconnect = useEffectEvent(() => {
    void sync();
  });
  useEffect(() => {
    const handler = () => onReconnect();
    window.addEventListener('online', handler);
    return () => window.removeEventListener('online', handler);
  }, []);

  // Auto-sync every 5 min when online + items pending
  useEffect(() => {
    if (!isOnline || pending === 0) return;
    const t = setInterval(() => { void sync(); }, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [isOnline, pending, sync]);

  const label = (): string => {
    if (syncing) return 'Sincronizando…';
    if (!isOnline && pending > 0) return `Sin señal — ${pending} guardados`;
    if (!isOnline) return 'Sin señal';
    if (pending > 0) return `Sincronizando ${pending}…`;
    return 'Sincronizado';
  };

  return { isOnline, pending, syncing, sync, label };
}
