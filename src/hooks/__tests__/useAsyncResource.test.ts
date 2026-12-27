import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useAsyncResource, type AsyncLoader } from '../useAsyncResource';
import { deferred, renderHook } from './_render-hook';

describe('useAsyncResource', () => {
  it('carga desde el primer render y publica el dato', async () => {
    const d = deferred<string>();
    const h = await renderHook(useAsyncResource<string>, () => d.promise);
    expect(h.history[0].loading).toBe(true);
    await act(async () => d.resolve('ok'));
    expect(h.current).toMatchObject({ data: 'ok', loading: false, error: null });
  });

  it('descarta la respuesta tardía de una petición anterior y aborta su señal', async () => {
    const a = deferred<string>();
    const b = deferred<string>();
    let signalA: AbortSignal | undefined;
    const loadA: AsyncLoader<string> = (s) => {
      signalA = s;
      return a.promise;
    };
    const h = await renderHook(useAsyncResource<string>, loadA);
    await h.rerender(() => b.promise);
    expect(signalA?.aborted).toBe(true);
    await act(async () => b.resolve('nuevo'));
    await act(async () => a.resolve('viejo'));
    expect(h.current.data).toBe('nuevo');
  });

  it('al cambiar de petición ningún render marca como listos los datos viejos', async () => {
    const h = await renderHook(useAsyncResource<string>, async () => 'uno');
    const desde = h.history.length;
    const d = deferred<string>();
    await h.rerender(() => d.promise);
    expect(h.history.slice(desde).every((r) => r.loading)).toBe(true);
    expect(h.current.data).toBe('uno');
  });

  it('un fallo conserva el último dato y reload lo recupera', async () => {
    const load = vi
      .fn<AsyncLoader<number>>()
      .mockResolvedValueOnce(1)
      .mockRejectedValueOnce(new Error('red'))
      .mockResolvedValueOnce(3);
    const h = await renderHook(useAsyncResource<number>, load);
    await act(async () => void h.current.reload());
    expect(h.current).toMatchObject({ data: 1, loading: false });
    expect((h.current.error as Error).message).toBe('red');
    await act(async () => void h.current.reload());
    expect(h.current).toMatchObject({ data: 3, loading: false, error: null });
  });

  it('la promesa de reload resuelve al terminar la petición', async () => {
    const h = await renderHook(useAsyncResource<number>, async () => 1);
    const done = vi.fn();
    await act(async () => void h.current.reload().then(done));
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('reload silencioso no levanta loading', async () => {
    const d = deferred<number>();
    const load = vi.fn<AsyncLoader<number>>().mockResolvedValueOnce(1).mockReturnValueOnce(d.promise);
    const h = await renderHook(useAsyncResource<number>, load);
    const desde = h.history.length;
    await act(async () => void h.current.reload({ silent: true }));
    await act(async () => d.resolve(2));
    expect(h.history.slice(desde).some((r) => r.loading)).toBe(false);
    expect(h.current.data).toBe(2);
  });

  it('sin loader no carga ni queda esperando', async () => {
    const h = await renderHook(useAsyncResource<number>, null);
    expect(h.current).toMatchObject({ data: undefined, loading: false, error: null });
  });

  it('setData edita el dato local', async () => {
    const h = await renderHook(useAsyncResource<number[]>, async () => [1]);
    await act(async () => h.current.setData((p) => [...(p ?? []), 2]));
    expect(h.current.data).toEqual([1, 2]);
  });
});
