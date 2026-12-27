'use client';

/**
 * syncService — envía a POST /api/pyme/entries lo que quedó en la cola del
 * equipo, con el mismo resultado que guardar en línea.
 */

import { ensureEntryId, getUnsentEntries, markSynced, setRejected } from './localDB';

export interface SyncResult {
  synced: number;
  /** Siguen en la cola y se reintentan después. */
  pending: number;
  /** El servidor no las acepta: no se reintentan solas. */
  rejected: number;
}

export interface NewEntry {
  id: string;
  bookId: string;
  description: string;
  kind: 'ingreso' | 'egreso';
  amount: number;
  category?: string | null;
  entryDate: string;
}

export type SendOutcome = 'saved' | 'rejected' | 'retry' | 'stop';

/** 4xx que se resuelven solos: sesión vencida, tiempo agotado, demasiadas peticiones. */
const TRANSIENT_4XX = new Set([401, 408, 429]);

/**
 * Un envío, igual en línea que desde la cola. `stop` = no tiene sentido seguir
 * con las demás ahora (sin red, sin sesión o con límite de peticiones).
 */
export async function sendEntry(entry: NewEntry): Promise<SendOutcome> {
  let status: number;
  try {
    const res = await fetch('/api/pyme/entries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: entry.id,
        bookId: entry.bookId,
        entryDate: entry.entryDate,
        description: entry.description,
        kind: entry.kind,
        amount: entry.amount,
        // El esquema acepta texto o ausente, no `null`.
        category: entry.category ?? undefined,
        status: 'confirmed',
      }),
    });
    if (res.ok) return 'saved';
    status = res.status;
  } catch {
    return 'stop';
  }
  if (TRANSIENT_4XX.has(status)) return 'stop';
  return status >= 400 && status < 500 ? 'rejected' : 'retry';
}

async function drainQueue(): Promise<SyncResult> {
  // Se lee con el turno ya tomado: lo que envió otra pestaña no vuelve a salir.
  const queue = (await getUnsentEntries()).filter((e) => !e.rejected);
  const result: SyncResult = { synced: 0, pending: queue.length, rejected: 0 };
  for (const entry of queue) {
    if (entry.localId === undefined) continue;
    const id = await ensureEntryId(entry.localId);
    const outcome = await sendEntry({ ...entry, id });
    if (outcome === 'stop') break;
    if (outcome === 'retry') continue;
    result.pending--;
    if (outcome === 'saved') {
      await markSynced(entry.localId);
      result.synced++;
    } else {
      await setRejected(entry.localId, true);
      result.rejected++;
    }
  }
  return result;
}

let inFlight: Promise<SyncResult> | null = null;

/**
 * Vacía la cola. Un solo envío a la vez: las llamadas simultáneas de esta
 * pestaña comparten la promesa y, entre pestañas, se espera el turno con
 * `navigator.locks` donde exista.
 */
export function syncPendingEntries(): Promise<SyncResult> {
  if (inFlight) return inFlight;
  const run: Promise<SyncResult> = (async () =>
    navigator.locks ? navigator.locks.request('utopia-pyme-sync', drainQueue) : drainQueue())();
  inFlight = run.finally(() => {
    inFlight = null;
  });
  return inFlight;
}

/** Vuelve a intentar lo rechazado. Sólo cuando la persona lo pide. */
export async function retryRejected(): Promise<SyncResult> {
  for (const e of await getUnsentEntries()) {
    if (e.rejected && e.localId !== undefined) await setRejected(e.localId, false);
  }
  return syncPendingEntries();
}
