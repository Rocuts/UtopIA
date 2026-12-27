'use client';

/**
 * Programas contables conectados, según el servidor. Una sola petición para
 * todas las pantallas que la necesitan a la vez.
 *
 * Mientras el servidor responde se muestra la copia de este navegador. Si la
 * petición falla, el estado es `failed`: no se sabe qué hay conectado.
 */
import { useSyncExternalStore } from 'react';
import type { ERPProvider } from '@/lib/erp/types';
import { ERP_NAMES, loadConnections, saveConnections, type StoredConnection } from './erp-connections';

export interface ErpConnection extends StoredConnection {
  /** Id de la conexión en el servidor; `null` si sólo la recuerda el navegador. */
  id: string | null;
}

export interface ErpConnections {
  status: 'loading' | 'ready' | 'failed';
  list: readonly ErpConnection[];
}

export type DisconnectOutcome = 'done' | 'gone' | 'session' | 'failed';

const REQUEST_LIMIT_MS = 15_000;
/** Vigencia de la lista para el asistente, que la pide con cada mensaje. */
const FRESH_MS = 60_000;
/** Lo más que un mensaje al asistente espera la primera lista. */
const CHAT_WAIT_MS = 2_000;

const EMPTY: ErpConnections = { status: 'loading', list: [] };
const listeners = new Set<() => void>();
let state: ErpConnections | null = null;
let readAt = 0;
let pending: Promise<void> | null = null;
let turn = 0;

function remembered(): StoredConnection[] {
  try {
    return loadConnections(window.localStorage);
  } catch {
    return [];
  }
}

function current(): ErpConnections {
  state ??= { status: 'loading', list: remembered().map((c) => ({ ...c, id: null })) };
  return state;
}

function commit(next: ErpConnections, save = next.status === 'ready'): void {
  state = next;
  if (save) {
    try {
      saveConnections(window.localStorage, [...next.list]);
    } catch {
      // Sin almacenamiento local sólo se pierde la copia inmediata.
    }
  }
  for (const listener of listeners) listener();
}

/** Convierte la respuesta del servidor; lanza si no trae la lista. */
function parseConnections(body: unknown): ErpConnection[] {
  const rows = (body as { connections?: unknown } | null)?.connections;
  if (!Array.isArray(rows)) throw new Error('invalid_response');
  const reads = new Map(remembered().map((c) => [c.provider, c.lastSync]));
  return (rows as Array<Record<'id' | 'provider' | 'name' | 'label' | 'connectedAt', string>>).map((r) => {
    const provider = r.provider as ERPProvider;
    const lastSync = reads.get(provider) ?? null;
    return {
      id: r.id,
      provider,
      companyName: r.label && r.label !== r.provider ? r.label : (ERP_NAMES[provider] ?? r.name),
      connectedAt: r.connectedAt,
      // Una lectura anterior a esta conexión es de otra que ya se quitó.
      lastSync: lastSync && lastSync >= r.connectedAt ? lastSync : null,
    };
  });
}

/**
 * Pide la lista. Las llamadas simultáneas comparten la petición; `force` pide
 * otra y descarta la que iba en curso, que puede ser anterior a un cambio.
 */
export function refreshErpConnections({ force = false } = {}): Promise<void> {
  if (pending && !force) return pending;
  const mine = ++turn;
  if (current().status === 'failed') commit({ ...current(), status: 'loading' });
  pending = (async () => {
    try {
      const res = await fetch('/api/erp/status', {
        cache: 'no-store',
        signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const list = parseConnections(await res.json());
      if (mine !== turn) return;
      readAt = Date.now();
      commit({ status: 'ready', list });
    } catch {
      if (mine === turn) commit({ ...current(), status: 'failed' });
    } finally {
      if (mine === turn) pending = null;
    }
  })();
  return pending;
}

/** Proveedores conectados para el asistente, sin demorar el mensaje. */
export async function connectedErpProviders(): Promise<string[]> {
  if (Date.now() - readAt > FRESH_MS) {
    const refresh = refreshErpConnections();
    if (readAt === 0) {
      await Promise.race([refresh, new Promise((done) => setTimeout(done, CHAT_WAIT_MS))]);
    }
  }
  return current().list.map((c) => c.provider);
}

/** Anota que este navegador acaba de leer datos de `provider`. */
export function markErpRead(provider: ERPProvider): void {
  const lastSync = new Date().toISOString();
  const now = current();
  commit({ ...now, list: now.list.map((c) => (c.provider === provider ? { ...c, lastSync } : c)) }, true);
}

export async function disconnectErp(id: string): Promise<DisconnectOutcome> {
  let status: number;
  try {
    const res = await fetch('/api/erp/disconnect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
      signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
    });
    status = res.status;
  } catch {
    return 'failed';
  }
  if (status === 401) return 'session';
  if (status !== 200 && status !== 404) return 'failed';
  const now = current();
  commit({ ...now, list: now.list.filter((c) => c.id !== id) }, true);
  void refreshErpConnections({ force: true });
  return status === 200 ? 'done' : 'gone';
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useErpConnections(): ErpConnections {
  return useSyncExternalStore(subscribe, current, () => EMPTY);
}
