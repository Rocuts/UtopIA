// ---------------------------------------------------------------------------
// Toda ruta que resuelve tenant responde 401 —nunca 500— si la sesión deja de
// ser válida entre `requireAuthSession()` y `getOrCreateWorkspace()`.
//
// Recorre el árbol de rutas: una ruta nueva entra sola en la prueba. Si con el
// cuerpo genérico no llega a resolver el workspace, hay que darle uno válido
// en BODIES (la prueba lo exige para no pasar en vacío).
// ---------------------------------------------------------------------------

import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { resolveWorkspace, AuthErr } = vi.hoisted(() => {
  class AuthErr extends Error {
    constructor() {
      super('Authentication required.');
      this.name = 'WorkspaceAuthRequiredError';
    }
  }
  return { resolveWorkspace: vi.fn(), AuthErr };
});

vi.mock('@/lib/db/workspace', () => ({
  WorkspaceAuthRequiredError: AuthErr,
  getOrCreateWorkspace: resolveWorkspace,
  requireWorkspace: async () => null,
  getCurrentWorkspaceId: async () => null,
}));
vi.mock('@/lib/auth/require-session', () => ({ requireAuthSession: async () => ({ ok: true }) }));
vi.mock('@/lib/db/client', () => ({
  getDb: () => {
    throw new Error('la ruta tocó la base sin tenant');
  },
}));

const API_ROOT = path.resolve(__dirname, '..');
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
const ID = '3f2b8c1e-5a77-4e0b-9c65-1d2e3f4a5b6c';
const PARAMS = Promise.resolve({ id: ID, bookId: ID, entryId: ID, uploadId: ID });
const FLAGS = [
  'UTOPIA_ENABLE_AUTO_ADJUSTMENTS',
  'UTOPIA_ENABLE_BANK_RECON',
  'UTOPIA_ENABLE_MONTHLY_CLOSE_WORKFLOW',
  'UTOPIA_ENABLE_NOTIFICATIONS',
  'UTOPIA_ENABLE_OCR_PROMOTE',
  'UTOPIA_ENABLE_TAX_ENGINE',
];

const GENERIC = { id: ID, entryId: ID, periodId: ID, bookId: ID, reason: 'motivo de prueba' };
const FECHA = '2026-01-31T00:00:00Z';
const ACCOUNTS = { assetAccountId: ID, depreciationAccountId: ID, expenseAccountId: ID };
const BODIES: Record<string, () => unknown> = {
  'PATCH sentinel/alerts': () => ({ alertId: ID, action: 'resolve' }),
  'POST accounting/adjustments/deferred-assets': () => ({
    ...ACCOUNTS,
    description: 'Seguro',
    totalAmount: '1200.00',
    amortizationStart: FECHA,
    amortizationEnd: '2026-12-31T00:00:00Z',
  }),
  'POST accounting/adjustments/fixed-assets': () => ({
    ...ACCOUNTS,
    code: 'AF-1',
    name: 'Equipo',
    category: 'equipo',
    acquisitionDate: FECHA,
    acquisitionCost: '1000.00',
    usefulLifeMonths: 60,
  }),
  'POST accounting/adjustments/provisions-config': () => ({
    provisionType: 'cesantias',
    rate: '0.0833',
    expenseAccountId: ID,
    liabilityAccountId: ID,
  }),
  'POST accounting/banking/accounts': () => ({ accountId: ID, bankName: 'B', accountNumber: '1' }),
  'POST accounting/banking/reconcile': () => ({ periodId: ID, bankAccountId: ID }),
  'POST accounting/journal': () => ({
    periodId: ID,
    entryDate: FECHA,
    description: 'Asiento',
    lines: [
      { accountId: ID, debit: '10.00', credit: '0' },
      { accountId: ID, debit: '0', credit: '10.00' },
    ],
  }),
  'POST accounting/journal/reverse': () => ({ originalEntryId: ID, reason: 'motivo' }),
  'POST accounting/periods': () => ({ year: 2026, month: 1 }),
  'POST notifications/subscriptions': () => ({
    channel: 'email',
    email: 'prueba@example.com',
    events: ['period.locked'],
  }),
  'POST upload': () => {
    const form = new FormData();
    form.set('file', new File(['nota de prueba'], 'nota.txt', { type: 'text/plain' }));
    return form;
  },
  'PUT pyme/empleador': () => ({ beneficiario114_1: null }),
  'PUT repair-session': () => ({
    conversationId: 'c1',
    errorMessage: 'e',
    rawCsv: null,
    language: 'es',
    status: 'open',
    adjustments: [],
  }),
};

function routeFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : routeFiles(p);
    return e.name === 'route.ts' ? [p] : [];
  });
}

const cases = routeFiles(API_ROOT).flatMap((file) => {
  const source = fs.readFileSync(file, 'utf8');
  if (!source.includes('await getOrCreateWorkspace()')) return [];
  const name = path.relative(API_ROOT, path.dirname(file));
  return METHODS.filter((m) => new RegExp(`export async function ${m}\\b`).test(source)).map(
    (method) => ({ key: `${method} ${name}`, name, method, file }),
  );
});

function buildRequest(key: string, name: string, method: string): NextRequest {
  const url = `http://localhost/api/${name}?periodId=${ID}&bookId=${ID}&bankAccountId=${ID}&conversationId=${ID}&year=2026&month=1`;
  if (method === 'GET' || method === 'DELETE') return new NextRequest(url, { method });
  const body = BODIES[key]?.() ?? GENERIC;
  if (body instanceof FormData) return new NextRequest(url, { method, body });
  return new NextRequest(url, {
    method,
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

describe('sesión caducada al resolver el workspace → 401', () => {
  beforeAll(() => {
    for (const flag of FLAGS) vi.stubEnv(flag, 'true');
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
  beforeEach(() => {
    resolveWorkspace.mockReset().mockRejectedValue(new AuthErr());
  });

  it('encuentra las rutas que resuelven tenant', () => {
    expect(cases.length).toBeGreaterThan(60);
  });

  it.each(cases)('$key', async ({ key, name, method, file }) => {
    const mod = await import(/* @vite-ignore */ file);
    const res: Response = await mod[method](buildRequest(key, name, method), { params: PARAMS });
    expect(resolveWorkspace, 'el cuerpo de prueba no llega a resolver el workspace').toHaveBeenCalled();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Authentication required.' });
  });
});
