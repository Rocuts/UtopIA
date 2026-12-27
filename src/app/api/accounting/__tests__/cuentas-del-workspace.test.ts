// ---------------------------------------------------------------------------
// Las cuentas PUC que llegan en el cuerpo deben pertenecer al workspace: si no,
// 400 y ninguna escritura. Cubre activos fijos, diferidos, provisiones y
// cuentas bancarias (alta y edición).
// ---------------------------------------------------------------------------

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { owned, writes } = vi.hoisted(() => ({
  owned: { ids: [] as string[] },
  writes: { count: 0 },
}));

vi.mock('@/lib/auth/require-session', () => ({ requireAuthSession: async () => ({ ok: true }) }));
vi.mock('@/lib/db/workspace', () => ({ getOrCreateWorkspace: async () => ({ id: 'ws-1' }) }));
vi.mock('@/lib/db/client', () => {
  const write = () => {
    writes.count += 1;
    const chain = { values: () => chain, set: () => chain, where: () => chain, returning: async () => [{ id: 'x' }] };
    return chain;
  };
  return {
    getDb: () => ({
      select: () => ({ from: () => ({ where: async () => owned.ids.map((id) => ({ id })) }) }),
      insert: write,
      update: write,
    }),
  };
});

const A = '3f2b8c1e-5a77-4e0b-9c65-1d2e3f4a5b01';
const B = '3f2b8c1e-5a77-4e0b-9c65-1d2e3f4a5b02';
const C = '3f2b8c1e-5a77-4e0b-9c65-1d2e3f4a5b03';
const D1 = '2026-01-01T00:00:00Z';
const D2 = '2026-12-31T00:00:00Z';

const activo = {
  code: 'AF-1',
  name: 'Equipo',
  category: 'equipo',
  assetAccountId: A,
  depreciationAccountId: B,
  expenseAccountId: C,
  acquisitionDate: D1,
  acquisitionCost: '1000.00',
  usefulLifeMonths: 60,
};
const diferido = {
  description: 'Seguro',
  assetAccountId: A,
  expenseAccountId: C,
  totalAmount: '1200.00',
  amortizationStart: D1,
  amortizationEnd: D2,
};

const CASES = [
  ['POST activos fijos', () => import('../adjustments/fixed-assets/route'), 'POST', activo],
  ['PATCH activos fijos', () => import('../adjustments/fixed-assets/[id]/route'), 'PATCH', { expenseAccountId: C }],
  ['POST diferidos', () => import('../adjustments/deferred-assets/route'), 'POST', diferido],
  ['PATCH diferidos', () => import('../adjustments/deferred-assets/[id]/route'), 'PATCH', { assetAccountId: C }],
  [
    'POST provisiones',
    () => import('../adjustments/provisions-config/route'),
    'POST',
    { provisionType: 'cesantias', rate: '0.0833', expenseAccountId: A, liabilityAccountId: C },
  ],
  ['POST banco', () => import('../banking/accounts/route'), 'POST', { accountId: C, bankName: 'B', accountNumber: '1' }],
  ['PATCH banco', () => import('../banking/accounts/[id]/route'), 'PATCH', { accountId: C }],
] as const;

describe('cuentas contables del cuerpo', () => {
  beforeEach(() => {
    vi.stubEnv('UTOPIA_ENABLE_AUTO_ADJUSTMENTS', 'true');
    vi.stubEnv('UTOPIA_ENABLE_BANK_RECON', 'true');
    writes.count = 0;
  });

  async function call(load: () => Promise<unknown>, method: string, body: unknown): Promise<Response> {
    const mod = (await load()) as Record<
      string,
      (r: Request, c: { params: Promise<{ id: string }> }) => Promise<Response>
    >;
    return mod[method](
      new Request('http://localhost/api/x', { method, body: JSON.stringify(body) }),
      { params: Promise.resolve({ id: A }) },
    );
  }

  it.each(CASES)('%s: una cuenta de otra empresa → 400 sin escribir', async (_n, load, method, body) => {
    owned.ids = [A, B]; // C no es del workspace
    const res = await call(load, method, body);
    expect(res.status).toBe(400);
    expect(writes.count).toBe(0);
  });

  it.each(CASES)('%s: cuentas propias → escribe', async (_n, load, method, body) => {
    owned.ids = [A, B, C];
    const res = await call(load, method, body);
    expect(res.status).toBeLessThan(300);
    expect(writes.count).toBe(1);
  });
});
