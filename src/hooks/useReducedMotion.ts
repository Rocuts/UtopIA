'use client';

import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

const mediaQuery = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(QUERY)
    : null;

function subscribe(onChange: () => void): () => void {
  const media = mediaQuery();
  media?.addEventListener('change', onChange);
  return () => media?.removeEventListener('change', onChange);
}

/**
 * `prefers-reduced-motion`, apto para SSR y vivo ante cambios del sistema.
 *
 * El `useReducedMotion` de `motion/react` lee la preferencia ya en el primer
 * render del cliente: con movimiento reducido el árbol no coincide con el HTML
 * del servidor y React descarta y regenera todo el workspace. Aquí el primer
 * render del cliente repite el valor del servidor (`false`) y después corrige.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => mediaQuery()?.matches ?? false,
    () => false,
  );
}
