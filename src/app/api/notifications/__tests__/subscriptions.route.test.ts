import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  gate: { ok: true } as { ok: boolean; response?: Response },
  delivery: false,
  confirm: vi.fn(),
  repo: {
    listEmailSubscriptions: vi.fn(),
    createSubscription: vi.fn(),
    findSubscriptionById: vi.fn(),
    updateSubscriptionEvents: vi.fn(),
    updateSubscriptionActive: vi.fn(),
  },
}));
vi.mock('@/lib/auth/require-session', () => ({ requireAuthSession: async () => h.gate }));
vi.mock('@/lib/db/workspace', () => ({ getOrCreateWorkspace: async () => ({ id: 'ws-1', name: 'Empresa' }) }));
vi.mock('@/lib/notifications/repository', () => h.repo);
vi.mock('@/lib/notifications/confirmation', () => ({ requestConfirmation: h.confirm }));
vi.mock('@/lib/notifications/availability', () => ({
  isEmailDeliveryReady: () => h.delivery,
  dispatchedEvents: () => ['period.locked'],
}));

import { GET, POST } from '../subscriptions/route';
import { DELETE, PATCH } from '../subscriptions/[id]/route';

const ID = '3f2b8c1e-5a77-4e0b-9c65-1d2e3f4a5b6c';
const row = (over: object = {}) => ({
  id: ID,
  workspaceId: 'ws-1',
  recipientId: 'a@empresa.test',
  email: 'a@empresa.test',
  events: ['period.locked'],
  active: false,
  webPushAuth: 'interno',
  ...over,
});
const req = (method: string, body?: unknown) =>
  new NextRequest('http://localhost/x', { method, ...(body ? { body: JSON.stringify(body) } : {}) });
const ctx = (id = ID) => ({ params: Promise.resolve({ id }) });
const ADD = { channel: 'email', email: ' A@Empresa.test ', events: ['period.locked', 'period.locked'] };

beforeEach(() => {
  h.gate = { ok: true };
  h.delivery = false;
  h.confirm.mockReset().mockResolvedValue('sent');
  for (const fn of Object.values(h.repo)) fn.mockReset();
  h.repo.listEmailSubscriptions.mockResolvedValue([]);
  h.repo.createSubscription.mockResolvedValue(row());
});

describe('/api/notifications/subscriptions', () => {
  it('lista la empresa de la sesión, dice si hay envío y no expone columnas internas', async () => {
    h.repo.listEmailSubscriptions.mockResolvedValue([row({ active: true })]);
    const body = await (await GET()).json();
    expect(h.repo.listEmailSubscriptions).toHaveBeenCalledWith('ws-1');
    expect(body).toEqual({
      items: [{ id: ID, email: 'a@empresa.test', events: ['period.locked'], confirmed: true }],
      delivery: false,
      events: ['period.locked'],
    });
  });

  it('agregar pide la confirmación del destinatario', async () => {
    const res = await POST(req('POST', ADD));
    expect(res.status).toBe(201);
    expect(h.repo.createSubscription).toHaveBeenCalledWith('ws-1', 'email', 'a@empresa.test', ['period.locked'], undefined);
    expect(h.confirm).toHaveBeenCalledTimes(1);
    expect(await res.json()).toMatchObject({ confirmation: 'sent', subscription: { confirmed: false } });
  });

  it('a quien ya confirmó no se le vuelve a escribir', async () => {
    h.repo.createSubscription.mockResolvedValue(row({ active: true }));
    expect(await (await POST(req('POST', ADD))).json()).toMatchObject({ confirmation: 'not_needed' });
    expect(h.confirm).not.toHaveBeenCalled();
  });

  it('rechaza eventos que nadie despacha', async () => {
    for (const event of ['reconciliation.broken', 'health_check.failed', '*']) {
      expect((await POST(req('POST', { ...ADD, events: [event] }))).status).toBe(400);
    }
    expect(h.repo.createSubscription).not.toHaveBeenCalled();
  });

  it('con la lista llena no agrega otro, pero sí cambia uno que ya está', async () => {
    const full = Array.from({ length: 20 }, (_, i) => row({ recipientId: `p${i}@empresa.test` }));
    h.repo.listEmailSubscriptions.mockResolvedValue(full);
    expect((await POST(req('POST', ADD))).status).toBe(409);
    h.repo.listEmailSubscriptions.mockResolvedValue([...full.slice(1), row()]);
    expect((await POST(req('POST', ADD))).status).toBe(201);
  });

  it('sin sesión no lee ni escribe', async () => {
    h.gate = { ok: false, response: new Response(null, { status: 401 }) };
    const all = [await GET(), await POST(req('POST', ADD)), await PATCH(req('PATCH', {}), ctx()), await DELETE(req('DELETE'), ctx())];
    expect(all.map((r) => r.status)).toEqual([401, 401, 401, 401]);
    for (const fn of Object.values(h.repo)) expect(fn).not.toHaveBeenCalled();
  });
});

describe('/api/notifications/subscriptions/[id]', () => {
  const body = { events: ['anomaly.detected'] };

  it('cambia los eventos dentro de la empresa', async () => {
    h.repo.findSubscriptionById.mockResolvedValue(row({ active: true }));
    h.repo.updateSubscriptionEvents.mockResolvedValue(row({ active: true, events: body.events }));
    const res = await PATCH(req('PATCH', body), ctx());
    expect(res.status).toBe(200);
    expect(h.repo.updateSubscriptionEvents).toHaveBeenCalledWith(ID, 'ws-1', body.events);
    expect((await PATCH(req('PATCH', { events: [] }), ctx())).status).toBe(400);
  });

  it('ajena, inexistente, quitada o con id mal formado responden 404', async () => {
    for (const found of [null, row({ workspaceId: 'ws-2' }), row({ events: [] })]) {
      h.repo.findSubscriptionById.mockResolvedValue(found);
      expect((await PATCH(req('PATCH', body), ctx())).status).toBe(404);
    }
    expect((await PATCH(req('PATCH', body), ctx('x'))).status).toBe(404);
    expect((await DELETE(req('DELETE'), ctx('x'))).status).toBe(404);
    expect(h.repo.updateSubscriptionEvents).not.toHaveBeenCalled();
  });

  it('quitar la desactiva', async () => {
    h.repo.findSubscriptionById.mockResolvedValue(row({ active: true }));
    expect((await DELETE(req('DELETE'), ctx())).status).toBe(200);
    expect(h.repo.updateSubscriptionActive).toHaveBeenCalledWith(ID, 'ws-1', false);
  });
});
