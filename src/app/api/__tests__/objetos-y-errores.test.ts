// ---------------------------------------------------------------------------
// Autorización por objeto y respuestas de error sin detalle interno.
// ---------------------------------------------------------------------------
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({ sub: null as unknown, update: vi.fn(), dispatch: vi.fn(), upload: vi.fn() }));
const DETALLE = 'relation "tabla_interna" does not exist';

vi.mock('@/lib/auth/require-session', () => ({ requireAuthSession: async () => ({ ok: true }) }));
vi.mock('@/lib/db/workspace', () => ({
  getOrCreateWorkspace: async () => ({ id: 'ws-1' }),
  getCurrentWorkspaceId: async () => 'ws-1',
}));
vi.mock('@/lib/db/client', () => ({
  getDb: () => {
    throw new Error(DETALLE);
  },
}));
vi.mock('@/lib/notifications/repository', () => ({
  findSubscriptionById: async () => h.sub,
  updateSubscriptionActive: h.update,
}));
vi.mock('@/lib/db/pyme', () => ({ getUpload: h.upload, getBook: async () => null }));

const ID = '3f2b8c1e-5a77-4e0b-9c65-1d2e3f4a5b6c';
const req = (path: string, method: string, body?: unknown) =>
  new NextRequest(`http://localhost${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('suscripciones de notificación', () => {
  it('ajena e inexistente responden el mismo 404 y no se modifican', async () => {
    const { DELETE } = await import('../notifications/subscriptions/[id]/route');
    const ctx = { params: Promise.resolve({ id: ID }) };
    h.sub = null;
    const missing = await DELETE(req('/x', 'DELETE'), ctx);
    h.sub = { id: ID, workspaceId: 'ws-2' };
    const foreign = await DELETE(req('/x', 'DELETE'), ctx);
    expect([missing.status, foreign.status]).toEqual([404, 404]);
    expect(await foreign.json()).toEqual(await missing.json());
    expect(h.update).not.toHaveBeenCalled();
  });
});

describe('imagen de un cuaderno', () => {
  it('responde 404 en solicitudes sucesivas (la respuesta no se comparte)', async () => {
    const { GET } = await import('../pyme/uploads/[uploadId]/image/route');
    h.upload.mockResolvedValue({ bookId: ID, imageUrl: 'data:image/png;base64,AA==' });
    for (let i = 0; i < 2; i++) {
      const res = await GET(req('/x', 'GET'), { params: Promise.resolve({ uploadId: ID }) });
      expect(res.status).toBe(404);
      expect(await res.text()).toBe('Not Found');
    }
  });
});

describe('Centinela', () => {
  it('valida el cuerpo', async () => {
    const { POST } = await import('../sentinel/check/route');
    expect((await POST(req('/x', 'POST', { periodId: 'no-uuid' }))).status).toBe(400);
    expect((await POST(req('/x', 'POST', { recipient: { a: 1 } }))).status).toBe(400);
  });

  it('un fallo interno no devuelve el mensaje original', async () => {
    const check = await import('../sentinel/check/route');
    const alerts = await import('../sentinel/alerts/route');
    const responses = [
      await check.POST(req('/x', 'POST', {})),
      await alerts.GET(req('/x', 'GET')),
      await alerts.PATCH(req('/x', 'PATCH', { alertId: ID, action: 'resolve' })),
    ];
    for (const res of responses) {
      expect(res.status).toBe(500);
      expect(await res.text()).not.toContain('tabla_interna');
    }
  });
});

describe('extracto bancario', () => {
  it('rechaza más de 5 MB', async () => {
    vi.stubEnv('UTOPIA_ENABLE_BANK_RECON', 'true');
    const { POST } = await import('../accounting/banking/imports/route');
    const form = new FormData();
    form.set('bankAccountId', ID);
    form.set('file', new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'extracto.csv'));
    const res = await POST(new Request('http://localhost/x', { method: 'POST', body: form }));
    expect(res.status).toBe(413);
    vi.unstubAllEnvs();
  });
});
