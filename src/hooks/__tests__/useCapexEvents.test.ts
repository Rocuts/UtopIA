import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useCapexEvents } from '../useCapexEvents';
import { renderHook } from './_render-hook';
import { installDom } from './_dom';

const KEY = 'utopia:capex-events:ws-1';
const GUARDADO = [{ id: 'a', name: 'Horno', monthOffset: 3, amountCop: 1000 }];

function fakeStorage(fallaAlEscribir = false) {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (fallaAlEscribir) throw new Error('QuotaExceededError');
      m.set(k, v);
    },
    map: m,
  };
}

let storage: ReturnType<typeof fakeStorage>;
const usar = (s: ReturnType<typeof fakeStorage>) => {
  storage = s;
  Object.defineProperty(window, 'localStorage', { value: s, configurable: true });
};

describe('useCapexEvents', () => {
  beforeEach(() => {
    installDom();
    usar(fakeStorage());
  });
  afterEach(() => storage.map.clear());

  it('montar no pisa lo guardado', async () => {
    storage.map.set(KEY, JSON.stringify(GUARDADO));
    const h = await renderHook(useCapexEvents, 'ws-1' as string);
    expect(h.current.events).toEqual(GUARDADO);
    expect(JSON.parse(storage.map.get(KEY)!)).toEqual(GUARDADO);
    await h.unmount();
  });

  it('agrega, quita y persiste; ignora meses fuera de 1..12', async () => {
    const h = await renderHook(useCapexEvents, 'ws-1' as string);
    await act(async () => {
      h.current.addEvent({ name: ' Camión ', monthOffset: 4, amountCop: 500 });
      h.current.addEvent({ name: 'x', monthOffset: 13, amountCop: 500 });
    });
    expect(h.current.events.map((e) => [e.name, e.monthOffset])).toEqual([['Camión', 4]]);
    expect(JSON.parse(storage.map.get(KEY)!)).toHaveLength(1);
    await act(async () => h.current.removeEvent(h.current.events[0].id));
    expect(h.current.events).toEqual([]);
    await h.unmount();
  });

  it('cambiar de workspace lee su propia lista', async () => {
    storage.map.set(KEY, JSON.stringify(GUARDADO));
    const h = await renderHook(useCapexEvents, 'ws-1' as string);
    await h.rerender('ws-2');
    expect(h.current.events).toEqual([]);
    await h.unmount();
  });

  it('un dato corrupto se lee como lista vacía', async () => {
    storage.map.set(KEY, '{no-json');
    const h = await renderHook(useCapexEvents, 'ws-1' as string);
    expect(h.current.events).toEqual([]);
    await h.unmount();
  });

  it('si el navegador no deja guardar, la lista sigue viva en la pestaña', async () => {
    usar(fakeStorage(true));
    const h = await renderHook(useCapexEvents, 'ws-quota');
    await act(async () => h.current.addEvent({ name: 'Bus', monthOffset: 1, amountCop: 1 }));
    expect(h.current.events).toHaveLength(1);
    await h.unmount();
  });
});
