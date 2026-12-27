import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred, renderHook } from '@/hooks/__tests__/_render-hook';
import { saveConnections } from '../erp-connections';

const CONECTADO = '2026-03-01T10:00:00.000Z';
const fila = (provider: string, name: string, id = `id-${provider}`) => ({
  id, provider, name, label: provider, connectedAt: CONECTADO, updatedAt: CONECTADO,
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const lecturas = () => fetchMock.mock.calls.filter(([url]) => url === '/api/erp/status').length;

let datos: Map<string, string>;
let store: typeof import('../erp-connections-store');

async function montar() {
  return renderHook(() => store.useErpConnections(), null);
}

beforeEach(async () => {
  vi.resetModules();
  datos = new Map();
  const localStorage = {
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => void datos.set(k, v),
  };
  const { installDom } = await import('@/hooks/__tests__/_dom');
  installDom();
  Object.defineProperty(window, 'localStorage', { value: localStorage, configurable: true });
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  store = await import('../erp-connections-store');
});

const recordar = (provider: 'siigo' | 'alegra', lastSync: string | null = null) =>
  saveConnections(window.localStorage, [{ provider, connectedAt: CONECTADO, lastSync, companyName: provider }]);

describe('conexiones ERP según el servidor', () => {
  it('muestra la copia del navegador y la reemplaza por la del servidor', async () => {
    recordar('alegra');
    const h = await montar();
    expect(h.current).toMatchObject({ status: 'loading', list: [{ provider: 'alegra', id: null }] });

    fetchMock.mockResolvedValue(json({ connections: [fila('siigo', 'Siigo')] }));
    await store.refreshErpConnections();
    await h.rerender(null);
    expect(h.current).toMatchObject({
      status: 'ready',
      list: [{ provider: 'siigo', id: 'id-siigo', companyName: 'Siigo' }],
    });
    await h.unmount();
  });

  it.each([
    ['sin red', () => Promise.reject(new TypeError('red'))],
    ['error del servidor', () => Promise.resolve(json({ error: 'x' }, 500))],
    ['respuesta sin lista', () => Promise.resolve(json({}))],
  ])('%s: queda como no leída, no como vacía', async (_caso, respuesta) => {
    recordar('siigo');
    fetchMock.mockImplementation(respuesta);
    await store.refreshErpConnections();
    const h = await montar();
    expect(h.current).toMatchObject({ status: 'failed', list: [{ provider: 'siigo' }] });
    await h.unmount();
  });

  it('las pantallas que preguntan a la vez comparten la petición', async () => {
    const d = deferred<Response>();
    fetchMock.mockReturnValue(d.promise);
    const todas = Promise.all([
      store.refreshErpConnections(),
      store.refreshErpConnections(),
      store.connectedErpProviders(),
      store.connectedErpProviders(),
    ]);
    d.resolve(json({ connections: [fila('siigo', 'Siigo')] }));
    const [, , chat] = await todas;
    expect(chat).toEqual(['siigo']);
    expect(await store.connectedErpProviders()).toEqual(['siigo']);
    expect(lecturas()).toBe(1);
  });

  it('el asistente no espera más de dos segundos y usa la copia del navegador', async () => {
    vi.useFakeTimers();
    try {
      recordar('siigo');
      fetchMock.mockReturnValue(new Promise(() => {}));
      const lista = store.connectedErpProviders();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(await lista).toEqual(['siigo']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('conserva la última lectura sólo si es de la conexión vigente', async () => {
    recordar('siigo', '2026-02-01T00:00:00.000Z');
    fetchMock.mockImplementation(async () => json({ connections: [fila('siigo', 'Siigo')] }));
    await store.refreshErpConnections();
    const h = await montar();
    expect(h.current.list[0].lastSync).toBeNull();
    store.markErpRead('siigo');
    await store.refreshErpConnections();
    await h.rerender(null);
    expect(h.current.list[0].lastSync).not.toBeNull();
    await h.unmount();
  });
});

describe('desconectar', () => {
  it('quita la fila y descarta una lista pedida antes', async () => {
    const vieja = deferred<Response>();
    fetchMock.mockReturnValueOnce(vieja.promise);
    const primera = store.refreshErpConnections();
    fetchMock.mockImplementation(async (url) =>
      url === '/api/erp/disconnect' ? json({ provider: 'siigo' }) : json({ connections: [] }),
    );
    expect(await store.disconnectErp('id-siigo')).toBe('done');
    vieja.resolve(json({ connections: [fila('siigo', 'Siigo')] }));
    await primera;
    await store.refreshErpConnections();
    expect(await store.connectedErpProviders()).toEqual([]);
    const [, init] = fetchMock.mock.calls.find(([url]) => url === '/api/erp/disconnect')!;
    expect(init).toMatchObject({ method: 'POST', body: JSON.stringify({ id: 'id-siigo' }) });
  });

  it.each([
    [404, 'gone'],
    [401, 'session'],
    [500, 'failed'],
  ])('HTTP %i → %s', async (status, esperado) => {
    fetchMock.mockImplementation(async (url) =>
      url === '/api/erp/disconnect' ? json({}, status) : json({ connections: [] }),
    );
    expect(await store.disconnectErp('id-siigo')).toBe(esperado);
  });

  it('sin red no la da por desconectada', async () => {
    fetchMock.mockImplementation(async () => json({ connections: [fila('siigo', 'Siigo')] }));
    await store.refreshErpConnections();
    fetchMock.mockRejectedValue(new TypeError('red'));
    expect(await store.disconnectErp('id-siigo')).toBe('failed');
    expect(await store.connectedErpProviders()).toEqual(['siigo']);
  });
});
