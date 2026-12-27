// Cola de anotaciones sin enviar: un solo envío a la vez, sin perder ni
// duplicar nada, y con el mismo cuerpo que el guardado en línea.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OfflineEntry } from '../localDB';

const cola = vi.hoisted(() => new Map<number, OfflineEntry>());

vi.mock('../localDB', () => ({
  getUnsentEntries: async () => [...cola.values()].filter((e) => !e.synced),
  ensureEntryId: async (localId: number) => {
    const e = cola.get(localId)!;
    e.id ??= crypto.randomUUID();
    return e.id;
  },
  markSynced: async (localId: number) => {
    cola.get(localId)!.synced = true;
  },
  setRejected: async (localId: number, rejected: boolean) => {
    cola.get(localId)!.rejected = rejected;
  },
}));

import { createEntryBodySchema } from '@/lib/validation/pyme-schemas';
import { retryRejected, syncPendingEntries } from '../syncService';

const LIBRO = '11111111-1111-4111-8111-111111111111';
const ID = '33333333-3333-4333-8333-333333333333';

const anotar = (localId: number, extra: Partial<OfflineEntry> = {}) =>
  cola.set(localId, {
    localId,
    id: crypto.randomUUID(),
    bookId: LIBRO,
    description: 'Venta',
    kind: 'ingreso',
    amount: 1000,
    entryDate: '2026-12-20',
    synced: false,
    createdAt: '2026-12-20T12:00:00.000Z',
    ...extra,
  });

const enviar = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const cuerpos = () => enviar.mock.calls.map(([, init]) => JSON.parse(String(init.body)));
const responder = (...estados: number[]) => {
  for (const status of estados) enviar.mockResolvedValueOnce(new Response('{}', { status }));
};

beforeEach(() => {
  cola.clear();
  enviar.mockReset();
  vi.stubGlobal('fetch', enviar);
});
afterEach(() => vi.unstubAllGlobals());

describe('syncPendingEntries', () => {
  it('manda el id de la cola y el estado confirmado, con un cuerpo que la API acepta', async () => {
    anotar(1, { id: ID });
    responder(201);
    expect(await syncPendingEntries()).toEqual({ synced: 1, pending: 0, rejected: 0 });
    expect(cuerpos()[0]).toMatchObject({ id: ID, status: 'confirmed' });
    expect(createEntryBodySchema.safeParse(cuerpos()[0]).success).toBe(true);
  });

  it('una entrada vieja (sin id y con category null) recibe id guardado y se omite category', async () => {
    anotar(1, { id: undefined, category: null });
    responder(500, 200);
    await syncPendingEntries();
    const id = cola.get(1)!.id;
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    await syncPendingEntries();
    expect(cuerpos().map((c) => c.id)).toEqual([id, id]);
    expect(cuerpos()[0]).not.toHaveProperty('category');
    expect(createEntryBodySchema.safeParse(cuerpos()[0]).success).toBe(true);
  });

  it('dos sincronizaciones simultáneas envían una sola vez', async () => {
    anotar(1);
    enviar.mockImplementation(async () => new Response('{}', { status: 201 }));
    const [a, b] = await Promise.all([syncPendingEntries(), syncPendingEntries()]);
    expect(a).toEqual(b);
    expect(enviar).toHaveBeenCalledTimes(1);
    await syncPendingEntries();
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it('usa el turno compartido entre pestañas cuando el navegador lo ofrece', async () => {
    const request = vi.fn((_n: string, fn: () => Promise<unknown>) => fn());
    vi.stubGlobal('navigator', { locks: { request } });
    anotar(1);
    responder(201);
    expect((await syncPendingEntries()).synced).toBe(1);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('lo rechazado (4xx) se conserva marcado y no se reintenta hasta que la persona lo pida', async () => {
    anotar(1);
    anotar(2);
    responder(400, 201);
    expect(await syncPendingEntries()).toEqual({ synced: 1, pending: 0, rejected: 1 });
    expect(cola.get(1)).toMatchObject({ synced: false, rejected: true });
    await syncPendingEntries();
    expect(enviar).toHaveBeenCalledTimes(2);
    responder(201);
    expect((await retryRejected()).synced).toBe(1);
    expect(cola.get(1)!.synced).toBe(true);
  });

  it.each([401, 408, 429])('%i no es un rechazo: queda pendiente y se detiene la tanda', async (status) => {
    anotar(1);
    anotar(2);
    responder(status);
    expect(await syncPendingEntries()).toEqual({ synced: 0, pending: 2, rejected: 0 });
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(cola.get(1)!.rejected).toBeUndefined();
  });

  it('con 5xx sigue con las demás; sin red, todo queda pendiente', async () => {
    anotar(1);
    anotar(2);
    responder(503, 201);
    expect(await syncPendingEntries()).toEqual({ synced: 1, pending: 1, rejected: 0 });
    enviar.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await syncPendingEntries()).toEqual({ synced: 0, pending: 1, rejected: 0 });
  });
});
