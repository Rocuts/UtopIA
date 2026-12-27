'use client';

/**
 * useSyncStatus — conexión y cola de anotaciones sin enviar de «Mi negocio».
 *
 * Envía lo pendiente al montar con conexión, al recuperarla y cada 5 minutos
 * mientras quede algo. `readable` distingue «no hay nada» de «no se pudo leer».
 */

import { useCallback, useEffect, useState } from 'react';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { getUnsentEntries, onQueueChange, type OfflineEntry } from '@/lib/pyme/localDB';
import { retryRejected, syncPendingEntries } from '@/lib/pyme/syncService';

const RETRY_MS = 5 * 60 * 1000;

export interface SyncStatus {
  isOnline: boolean;
  /** `null` hasta la primera lectura; `false` si el equipo no dejó leer la cola. */
  readable: boolean | null;
  /** Anotaciones que se enviarán solas. */
  pending: number;
  /** Anotaciones que el servidor no aceptó. */
  rejected: OfflineEntry[];
  syncing: boolean;
  /** Reintenta también lo rechazado. */
  retry: () => Promise<void>;
}

const NO_ENTRIES: OfflineEntry[] = [];

export function useSyncStatus(): SyncStatus {
  const isOnline = useOnlineStatus();
  const [queue, setQueue] = useState<OfflineEntry[]>(NO_ENTRIES);
  const [readable, setReadable] = useState<boolean | null>(null);
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(
    () =>
      getUnsentEntries().then(
        (entries) => {
          setQueue(entries);
          setReadable(true);
        },
        () => setReadable(false),
      ),
    [],
  );

  const run = useCallback(
    async (send: () => Promise<unknown>) => {
      setSyncing(true);
      try {
        await send();
      } catch {
        // `refresh` deja a la vista lo que siga sin enviar.
      } finally {
        await refresh();
        setSyncing(false);
      }
    },
    [refresh],
  );

  useEffect(() => {
    void refresh();
    return onQueueChange(() => void refresh());
  }, [refresh]);

  const rejected = queue.filter((e) => e.rejected);
  const pending = queue.length - rejected.length;
  const hasPending = pending > 0;

  // Corre al montar, al volver la señal y cuando entra algo nuevo a la cola.
  useEffect(() => {
    if (!isOnline || !hasPending) return;
    const send = () => void run(syncPendingEntries);
    const first = setTimeout(send, 0);
    const again = setInterval(send, RETRY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(again);
    };
  }, [isOnline, hasPending, run]);

  const retry = useCallback(() => run(retryRejected), [run]);

  return { isOnline, readable, pending, rejected, syncing, retry };
}
