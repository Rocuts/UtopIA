import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useVisibleInterval } from '../useVisibleInterval';
import { installDom } from './_dom';
import { renderHook } from './_render-hook';

const HORA = 60 * 60_000;

function mostrar(visible: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: !visible });
  document.dispatchEvent(new window.Event('visibilitychange'));
}

describe('useVisibleInterval', () => {
  beforeEach(() => {
    installDom();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    mostrar(true);
  });
  afterEach(() => vi.useRealTimers());

  const montar = (run: () => void, ms: number | null) =>
    renderHook((p: { ms: number | null }) => useVisibleInterval(run, p.ms), { ms });

  it('no consulta con la pestaña oculta y al volver consulta una sola vez', async () => {
    const run = vi.fn();
    const h = await montar(run, HORA);
    vi.advanceTimersByTime(HORA);
    expect(run).toHaveBeenCalledTimes(1);
    mostrar(false);
    vi.advanceTimersByTime(10 * HORA);
    expect(run).toHaveBeenCalledTimes(1);
    mostrar(true);
    expect(run).toHaveBeenCalledTimes(2);
    mostrar(false);
    mostrar(true);
    expect(run).toHaveBeenCalledTimes(2);
    await h.unmount();
    vi.advanceTimersByTime(2 * HORA);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('con null no hace nada', async () => {
    const run = vi.fn();
    const h = await montar(run, null);
    vi.advanceTimersByTime(HORA);
    expect(run).not.toHaveBeenCalled();
    await h.unmount();
  });
});
