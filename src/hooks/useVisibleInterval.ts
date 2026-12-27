'use client';

import { useEffect } from 'react';

/**
 * Repite `run` cada `everyMs` sólo con la pestaña a la vista; al volver a ella,
 * lo ejecuta enseguida si ya tocaba. `null` lo apaga.
 *
 * Una pestaña olvidada en segundo plano que siga consultando impide que la base
 * de datos se duerma, y ese tiempo se cobra.
 */
export function useVisibleInterval(run: () => void, everyMs: number | null): void {
  useEffect(() => {
    if (everyMs === null) return;
    let last = Date.now();
    const go = () => {
      last = Date.now();
      run();
    };
    const id = setInterval(() => {
      if (!document.hidden) go();
    }, everyMs);
    const onVisible = () => {
      if (!document.hidden && Date.now() - last >= everyMs) go();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [run, everyMs]);
}
