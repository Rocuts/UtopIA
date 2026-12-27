'use client';

/**
 * localDB — cola de anotaciones Pyme que no han llegado al servidor (IndexedDB).
 *
 * Cada anotación lleva el `id` con el que se intentó guardar: el servidor lo usa
 * como llave, así que reenviarla no la duplica. `syncService` vacía la cola.
 */

import { openDB, type IDBPDatabase } from 'idb';

const DB_NAME = 'utopia-pyme-offline-v1';
const DB_VERSION = 1;

export interface OfflineEntry {
  localId?: number;
  /** Ausente en lo guardado antes de que la cola asignara ids; ver `ensureEntryId`. */
  id?: string;
  bookId: string;
  description: string;
  kind: 'ingreso' | 'egreso';
  amount: number;
  /** `null` en lo guardado por versiones anteriores: se envía como ausente. */
  category?: string | null;
  entryDate: string;
  synced: boolean;
  /** El servidor la rechazó: no se reintenta sola, pero se conserva. */
  rejected?: boolean;
  createdAt: string;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('pending')) {
          const store = db.createObjectStore('pending', { keyPath: 'localId', autoIncrement: true });
          store.createIndex('synced', 'synced');
          store.createIndex('createdAt', 'createdAt');
        }
      },
    });
    // Un fallo al abrir no debe quedar recordado para el resto de la sesión.
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

// ─── Avisos de cambio ────────────────────────────────────────────────────────

const listeners = new Set<() => void>();

/** Avisa cuando cambia la cola en esta pestaña. Devuelve cómo dejar de escuchar. */
export function onQueueChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const notify = () => listeners.forEach((l) => l());

// ─── Cola ────────────────────────────────────────────────────────────────────

export async function enqueueEntry(
  entry: Omit<OfflineEntry, 'localId' | 'synced' | 'rejected' | 'createdAt'> & { id: string },
): Promise<number> {
  const db = await getDB();
  const localId = (await db.add('pending', {
    ...entry,
    synced: false,
    createdAt: new Date().toISOString(),
  })) as number;
  notify();
  return localId;
}

/**
 * Lo que no ha llegado al servidor, rechazadas incluidas. Se filtra en memoria:
 * `synced` es booleano y un booleano no es clave válida de IndexedDB, así que el
 * índice `synced` no se puede consultar (lanza DataError).
 */
export async function getUnsentEntries(): Promise<OfflineEntry[]> {
  const db = await getDB();
  return ((await db.getAll('pending')) as OfflineEntry[]).filter((e) => !e.synced);
}

async function patchEntry(
  localId: number,
  patch: (e: OfflineEntry) => Partial<OfflineEntry>,
): Promise<OfflineEntry | undefined> {
  const db = await getDB();
  const tx = db.transaction('pending', 'readwrite');
  const item = (await tx.store.get(localId)) as OfflineEntry | undefined;
  const next = item && { ...item, ...patch(item) };
  if (next) await tx.store.put(next);
  await tx.done;
  return next;
}

/**
 * Id con el que se envía. A las anotaciones antiguas les asigna uno y lo guarda
 * ANTES del primer envío, para que un reintento use el mismo. Leer y escribir en
 * una sola transacción evita que dos pestañas asignen ids distintos.
 */
export async function ensureEntryId(localId: number): Promise<string> {
  const entry = await patchEntry(localId, (e) => ({ id: e.id ?? crypto.randomUUID() }));
  if (!entry?.id) throw new Error('entry_not_found');
  return entry.id;
}

/** Borra del equipo una anotación. Sólo cuando la persona lo pide. */
export async function discardEntry(localId: number): Promise<void> {
  const db = await getDB();
  await db.delete('pending', localId);
  notify();
}

export async function markSynced(localId: number): Promise<void> {
  await patchEntry(localId, () => ({ synced: true, rejected: false }));
  notify();
}

export async function setRejected(localId: number, rejected: boolean): Promise<void> {
  await patchEntry(localId, () => ({ rejected }));
  notify();
}
