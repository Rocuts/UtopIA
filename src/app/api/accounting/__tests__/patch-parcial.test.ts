// ---------------------------------------------------------------------------
// Un PATCH escribe sólo los campos que llegaron. En zod 4 `.partial()` conserva
// los `.default()`: derivar el esquema de edición del de creación reescribía
// valor residual, método y categoría cada vez que se cambiaba otro campo.
// ---------------------------------------------------------------------------
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock('@/lib/auth/require-session', () => ({ requireAuthSession: async () => ({ ok: true }) }));
vi.mock('@/lib/db/workspace', () => ({ getOrCreateWorkspace: async () => ({ id: 'ws-1' }) }));
vi.mock('@/lib/db/client', () => ({
  getDb: () => ({
    update: () => ({
      set: (values: Record<string, unknown>) => {
        h.set(values);
        return { where: () => ({ returning: async () => [{ id: 'a-1' }] }) };
      },
    }),
  }),
}));

import {
  deferredAssetCreateSchema,
  deferredAssetUpdateSchema,
  fixedAssetCreateSchema,
  fixedAssetUpdateSchema,
  provisionsConfigCreateSchema,
  provisionsConfigUpdateSchema,
} from '../adjustments/_shared';
import { PATCH as patchDeferred } from '../adjustments/deferred-assets/[id]/route';
import { PATCH as patchFixed } from '../adjustments/fixed-assets/[id]/route';

const U = '3f2b8c1e-5a77-4e0b-9c65-1d2e3f4a5b6c';
const D = '2026-01-01T00:00:00Z';
const ctx = { params: Promise.resolve({ id: 'a-1' }) };
const patch = (body: unknown) =>
  new Request('http://localhost/x', { method: 'PATCH', body: JSON.stringify(body) });

async function camposEscritos(route: typeof patchFixed, body: unknown): Promise<string[]> {
  const res = await route(patch(body), ctx);
  expect(res.status).toBe(200);
  return Object.keys(h.set.mock.calls[0][0]).filter((k) => k !== 'updatedAt');
}

beforeEach(() => {
  h.set.mockClear();
  vi.stubEnv('UTOPIA_ENABLE_AUTO_ADJUSTMENTS', 'true');
});

describe('PATCH parcial', () => {
  it('activo fijo: cambiar el nombre no toca valor residual ni método', async () => {
    expect(await camposEscritos(patchFixed, { name: 'Camión' })).toEqual(['name']);
  });

  it('activo fijo: el valor residual enviado sí se escribe', async () => {
    expect(await camposEscritos(patchFixed, { salvageValue: '500000.00' })).toEqual(['salvageValue']);
    expect(h.set.mock.calls[0][0].salvageValue).toBe('500000.00');
  });

  it('diferido: cambiar la descripción no toca la categoría', async () => {
    expect(await camposEscritos(patchDeferred, { description: 'Póliza' })).toEqual(['description']);
  });

  it.each([
    ['activo fijo', fixedAssetUpdateSchema],
    ['diferido', deferredAssetUpdateSchema],
    ['provisiones', provisionsConfigUpdateSchema],
  ])('%s: un cuerpo vacío no produce campos', (_n, schema) => {
    expect(schema.parse({})).toEqual({});
  });

  it('la edición valida igual que la creación', () => {
    expect(fixedAssetUpdateSchema.safeParse({ depreciationMethod: 'accelerated' }).success).toBe(false);
    expect(fixedAssetUpdateSchema.safeParse({ salvageValue: '-1' }).success).toBe(false);
    expect(provisionsConfigUpdateSchema.safeParse({ cadence: 'weekly' }).success).toBe(false);
  });
});

describe('creación: conserva los valores por defecto', () => {
  it('activo fijo, diferido y provisiones', () => {
    expect(
      fixedAssetCreateSchema.parse({
        code: 'A', name: 'A', category: 'c', assetAccountId: U, depreciationAccountId: U,
        expenseAccountId: U, acquisitionDate: D, acquisitionCost: '1', usefulLifeMonths: 12,
      }),
    ).toMatchObject({ salvageValue: '0', depreciationMethod: 'straight_line' });
    expect(
      deferredAssetCreateSchema.parse({
        description: 'd', assetAccountId: U, expenseAccountId: U, totalAmount: '1',
        amortizationStart: D, amortizationEnd: D,
      }),
    ).toMatchObject({ category: 'other' });
    expect(
      provisionsConfigCreateSchema.parse({
        provisionType: 'prima', rate: '0.0833', expenseAccountId: U, liabilityAccountId: U,
      }),
    ).toMatchObject({ baseAccountCodes: [], cadence: 'monthly', active: true });
  });
});
