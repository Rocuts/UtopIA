// POST /api/erp/connect — lo que se guarda descifra con el workspace_id y el
// proveedor de la propia fila, y con ninguno otro.

import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ErpCredential } from '@/lib/db/schema';

const WORKSPACE = '11111111-1111-4111-8111-111111111111';

vi.mock('@/lib/auth/require-session', () => ({ requireAuthSession: async () => ({ ok: true }) }));
vi.mock('@/lib/db/workspace', () => ({ requireWorkspace: async () => ({ id: WORKSPACE }) }));
vi.mock('@/lib/erp/registry', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/erp/registry')>()),
  getConnector: async () => ({ testConnection: async () => true }),
}));

const inserted: Array<Record<string, unknown>> = [];
const updated: Array<Record<string, unknown>> = [];
vi.mock('@/lib/db/client', () => ({
  getDb: () => ({
    insert: () => ({
      values: (row: Record<string, unknown>) => {
        inserted.push(row);
        return {
          onConflictDoUpdate: ({ set }: { set: Record<string, unknown> }) => {
            updated.push(set);
            return { returning: async () => [{ id: 'cred-1' }] };
          },
        };
      },
    }),
  }),
}));

const { POST } = await import('../route');
const { loadCredentials } = await import('@/lib/erp/credentials');

beforeEach(() => {
  inserted.length = 0;
  updated.length = 0;
  vi.stubEnv('UTOPIA_VAULT_KEY', randomBytes(32).toString('base64'));
  vi.stubEnv('UTOPIA_VAULT_PQ_SEED', randomBytes(32).toString('base64'));
});
afterEach(() => vi.unstubAllEnvs());

describe('POST /api/erp/connect', () => {
  it('ata el sobre v2 a la fila que escribe', async () => {
    const res = await POST(
      new Request('http://x/api/erp/connect', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider: 'siigo', credentials: { apiKey: 'clave-siigo' } }),
      }),
    );
    expect(res.status).toBe(200);

    const row = inserted[0] as unknown as ErpCredential;
    expect(row.encryptedSecret).toMatch(/^v2:xwing-a256gcm:/);
    expect(updated[0].encryptedSecret).toBe(row.encryptedSecret);
    expect(loadCredentials(row).apiKey).toBe('clave-siigo');

    const foreign = '99999999-9999-4999-8999-999999999999';
    expect(() => loadCredentials({ ...row, workspaceId: foreign })).toThrow(/decrypt failed/);
    expect(() => loadCredentials({ ...row, provider: 'alegra' })).toThrow(/decrypt failed/);
  });
});
