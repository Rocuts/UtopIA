// Quien escribe y quien lee cada columna cifrada usan el MISMO contexto, y los
// lectores siguen funcionando durante una rotación de claves.

import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ApiWebhookEndpointRow } from '@/lib/db/schema';

const signSpy = vi.fn<(...args: unknown[]) => string>(() => 'v1,firma');
vi.mock('@/lib/api/webhooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/webhooks')>()),
  signWebhookPayload: (...args: unknown[]) => signSpy(...args),
}));
vi.mock('@/lib/api/webhook-emitter', () => ({ emitWebhookEvent: async () => {} }));

/** Respuestas de `select` en orden; `insert` guarda lo escrito. */
const selects: unknown[][] = [];
const inserts: Array<Record<string, unknown>> = [];
const db = {
  select: () => ({
    from: () => ({ where: () => ({ limit: async () => selects.shift() ?? [] }) }),
  }),
  insert: () => ({
    values: (row: Record<string, unknown>) => {
      const stored = { createdAt: new Date(), updatedAt: new Date(), status: 'enabled', ...row };
      inserts.push(stored);
      return Object.assign(Promise.resolve(), { returning: async () => [stored] });
    },
  }),
  update: () => ({ set: () => ({ where: async () => undefined }) }),
};
vi.mock('@/lib/db/client', () => ({ getDb: () => db }));

const { createWebhookEndpoint, secretPreviewOf } = await import('@/lib/api/webhook-endpoints');
const { createTrialBalance, getTrialBalanceDetail } = await import('@/lib/api/trial-balances');
const { attemptDelivery } = await import('@/lib/workflows/webhook-delivery/steps/attempt');

type Db = Parameters<typeof createWebhookEndpoint>[0];
const WS = '11111111-1111-4111-8111-111111111111';
const OTHER = '99999999-9999-4999-8999-999999999999';
const fresh = () => randomBytes(32).toString('base64');

function rotateKeys() {
  vi.stubEnv('UTOPIA_VAULT_KEY_PREV', process.env.UTOPIA_VAULT_KEY!);
  vi.stubEnv('UTOPIA_VAULT_KEY', fresh());
  if (process.env.UTOPIA_VAULT_PQ_SEED) {
    vi.stubEnv('UTOPIA_VAULT_PQ_SEED_PREV', process.env.UTOPIA_VAULT_PQ_SEED);
    vi.stubEnv('UTOPIA_VAULT_PQ_SEED', fresh());
  }
}

beforeEach(() => {
  selects.length = 0;
  inserts.length = 0;
  signSpy.mockClear();
  vi.stubEnv('UTOPIA_VAULT_KEY', fresh());
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe.each(['v1', 'v2'] as const)('sobres %s', (format) => {
  beforeEach(() => vi.stubEnv('UTOPIA_VAULT_PQ_SEED', format === 'v2' ? fresh() : ''));

  async function newEndpoint() {
    const result = await createWebhookEndpoint(db as unknown as Db, WS, {
      url: 'https://cliente.example.com/hook',
      events: ['ping'],
    });
    if (result.status !== 201) throw new Error(JSON.stringify(result));
    const row = inserts[0] as unknown as ApiWebhookEndpointRow;
    expect(row.secretEncrypted.startsWith(`${format}:`)).toBe(true);
    return { row, secret: result.body.secret as string };
  }

  async function deliver(row: ApiWebhookEndpointRow) {
    selects.push(
      [{ id: '44444444-4444-4444-8444-444444444444', endpointId: row.id, status: 'pending', payload: {} }],
      [row],
    );
    return attemptDelivery({ messageId: 'm', attemptN: 1 });
  }

  it('webhook: el detalle y la entrega recuperan el secreto emitido', async () => {
    const { row, secret } = await newEndpoint();
    expect(secretPreviewOf(row)).toBe(`whsec_…${secret.slice(-4)}`);
    await deliver(row);
    expect(signSpy.mock.calls[0][0]).toBe(secret);
  });

  it('webhook: se lee a mitad de una rotación', async () => {
    const { row, secret } = await newEndpoint();
    rotateKeys();
    expect(secretPreviewOf(row)).toBe(`whsec_…${secret.slice(-4)}`);
    await deliver(row);
    expect(signSpy.mock.calls[0][0]).toBe(secret);
  });

  it('balance: el detalle recompone lo remitido, también a mitad de una rotación', async () => {
    const created = await createTrialBalance(db as unknown as Db, {
      workspaceId: WS,
      idempotencyKey: null,
      body: {
        csv: 'codigo,nombre,saldo\n1105,Caja,1000000\n2205,Proveedores,400000\n3115,Aportes,600000',
        period_label: '2026',
      },
    });
    if (created.status !== 201) throw new Error(JSON.stringify(created));
    const row = inserts[0];
    expect((row.rawRowsEncrypted as string).startsWith(`${format}:`)).toBe(true);

    selects.push([row]);
    const detail = await getTrialBalanceDetail(db as unknown as Db, WS, created.publicId);
    expect(detail?.control_totals).toEqual(created.body.control_totals);

    rotateKeys();
    selects.push([row]);
    const during = await getTrialBalanceDetail(db as unknown as Db, WS, created.publicId);
    expect(during?.control_totals).toEqual(created.body.control_totals);
  });
});

describe('sobres v2 fuera de su fila', () => {
  beforeEach(() => vi.stubEnv('UTOPIA_VAULT_PQ_SEED', fresh()));

  it('un secreto de webhook copiado a otro endpoint o espacio no se usa', async () => {
    await createWebhookEndpoint(db as unknown as Db, WS, {
      url: 'https://cliente.example.com/hook',
      events: ['ping'],
    });
    const row = inserts[0] as unknown as ApiWebhookEndpointRow;
    expect(secretPreviewOf({ ...row, workspaceId: OTHER })).toBe('whsec_…????');
    expect(secretPreviewOf({ ...row, id: OTHER })).toBe('whsec_…????');
  });
});
