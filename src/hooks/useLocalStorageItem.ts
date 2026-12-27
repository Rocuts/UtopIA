'use client';

import { useCallback, useSyncExternalStore } from 'react';

const listeners = new Map<string, Set<() => void>>();

/**
 * Valores que `localStorage` no aceptó (cuota, modo privado). Sirven a esta
 * pestaña mientras viva, para que un guardado fallido no borre lo escrito.
 */
const unsaved = new Map<string, string>();

function read(key: string): string | null {
  const pending = unsaved.get(key);
  if (pending !== undefined) return pending;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Escribe y avisa a los componentes de esta pestaña que leen `key`. */
export function updateLocalStorageItem(
  key: string,
  updater: (prev: string | null) => string,
): void {
  const value = updater(read(key));
  try {
    window.localStorage.setItem(key, value);
    unsaved.delete(key);
  } catch {
    unsaved.set(key, value);
  }
  listeners.get(key)?.forEach((notify) => notify());
}

function subscribe(key: string, notify: () => void): () => void {
  const set = listeners.get(key) ?? new Set();
  listeners.set(key, set.add(notify));
  // `storage` sólo se emite en las OTRAS pestañas; `key === null` es un clear().
  const onStorage = (e: StorageEvent) => {
    if (e.key === key || e.key === null) notify();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    set.delete(notify);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Texto crudo de una clave de `localStorage`, reactivo a cambios propios y de
 * otras pestañas. En el servidor y al hidratar vale `null`, así que el HTML
 * coincide; el valor real entra en el render siguiente.
 */
export function useLocalStorageItem(key: string): string | null {
  return useSyncExternalStore(
    useCallback((notify: () => void) => subscribe(key, notify), [key]),
    () => read(key),
    () => null,
  );
}
