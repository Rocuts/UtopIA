'use client';

import { useCallback, useEffect, useState } from 'react';

/** Trabajo asíncrono que produce `T`. `signal` se aborta si la petición quedó obsoleta. */
export type AsyncLoader<T> = (signal: AbortSignal) => Promise<T>;

export interface AsyncResource<T> {
  /** Último dato resuelto. Se conserva mientras se recarga y si la recarga falla. */
  data: T | undefined;
  /** Error de la petición vigente; `null` mientras carga o si terminó bien. */
  error: unknown;
  /** `true` desde el primer render hasta que se resuelve la petición vigente. */
  loading: boolean;
  /**
   * Repite la petición. Resuelve cuando termina (bien o mal) o queda obsoleta.
   * `silent` no levanta `loading`: útil para refrescos de fondo.
   */
  reload: (opts?: { silent?: boolean }) => Promise<void>;
  /** Edición local (optimista) del último dato resuelto. */
  setData: (updater: (prev: T | undefined) => T | undefined) => void;
}

interface Request {
  silent: boolean;
  done?: () => void;
}

interface Settled<T> {
  load: AsyncLoader<T> | null;
  request: Request | null;
  data: T | undefined;
  error: unknown;
}

const INITIAL_REQUEST: Request = { silent: false };

/**
 * Carga datos remotos al montar y cada vez que cambia `load`.
 *
 * La IDENTIDAD de `load` identifica la petición: hay que memorizarla
 * (`useCallback`/`useMemo`) con las variables de las que depende. `null` = no
 * hay nada que cargar (p. ej. un panel cerrado).
 *
 * `loading` se DERIVA comparando la petición vigente con la última resuelta, en
 * vez de llamar `setLoading(true)` dentro del efecto: no hay render intermedio
 * con datos viejos marcados como listos. Al cambiar `load` se aborta la
 * petición anterior y su respuesta tardía se descarta.
 */
export function useAsyncResource<T>(load: AsyncLoader<T> | null): AsyncResource<T> {
  const [request, setRequest] = useState<Request>(INITIAL_REQUEST);
  const [settled, setSettled] = useState<Settled<T>>({
    load: null,
    request: null,
    data: undefined,
    error: null,
  });

  useEffect(() => {
    if (!load) {
      request.done?.();
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    load(signal)
      .then(
        (data) => {
          if (!signal.aborted) setSettled({ load, request, data, error: null });
        },
        (error: unknown) => {
          if (!signal.aborted) {
            setSettled((prev) => ({
              load,
              request,
              data: prev.data,
              error: error ?? new Error('load_failed'),
            }));
          }
        },
      )
      .finally(() => request.done?.());
    return () => controller.abort();
  }, [load, request]);

  const reload = useCallback(
    (opts?: { silent?: boolean }) =>
      new Promise<void>((done) => {
        setRequest({ silent: opts?.silent ?? false, done });
      }),
    [],
  );

  const setData = useCallback(
    (updater: (prev: T | undefined) => T | undefined) =>
      setSettled((prev) => ({ ...prev, data: updater(prev.data) })),
    [],
  );

  const current = settled.load === load && settled.request === request;
  const loading =
    load !== null && (settled.load !== load || (settled.request !== request && !request.silent));

  return { data: settled.data, error: current ? settled.error : null, loading, reload, setData };
}
