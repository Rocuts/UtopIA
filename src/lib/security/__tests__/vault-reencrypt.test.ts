import { randomBytes } from 'node:crypto';
import { getTableColumns, getTableName } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiTrialBalances, apiWebhookEndpoints, erpCredentials } from '@/lib/db/schema';

import { decryptSecret, encryptSecret } from '../vault';
import {
  planReencryption,
  reencryptColumn,
  VAULT_COLUMNS,
  type Queryable,
  type ReencryptRowEvent,
} from '../vault-reencrypt';
import { erpCredentialContext, webhookEndpointContext } from '../vault-context';

const fresh = () => randomBytes(32).toString('base64');
const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(900);
const [ERP, WEBHOOKS] = VAULT_COLUMNS;

beforeEach(() => vi.stubEnv('UTOPIA_VAULT_KEY', fresh()));
afterEach(() => vi.unstubAllEnvs());

interface Row {
  id: string;
  workspace_id: string;
  record: string;
  envelope: string;
}

/** Tabla en memoria con la semántica de las dos sentencias que se emiten. */
function fakeDb(rows: Row[], beforeUpdate?: (row: Row) => void) {
  const statements: string[] = [];
  const db: Queryable = {
    async query(sql, params) {
      statements.push(sql.trim().split(/\s+/)[0]);
      if (sql.trim().startsWith('SELECT')) {
        const [after, limit] = params as [string | null, number];
        const page = rows
          .filter((r) => after === null || r.id > after)
          .sort((a, b) => a.id.localeCompare(b.id))
          .slice(0, limit);
        return { rows: page.map((r) => ({ ...r })), rowCount: page.length };
      }
      const [next, id, previous] = params as string[];
      const row = rows.find((r) => r.id === id)!;
      beforeUpdate?.(row);
      if (row.envelope !== previous) return { rows: [], rowCount: 0 };
      row.envelope = next;
      return { rows: [], rowCount: 1 };
    },
  };
  return { db, statements };
}

const webhookRow = (n: number, secret: string): Row => ({
  id: uuid(n),
  workspace_id: WS,
  record: uuid(n),
  envelope: encryptSecret(secret, webhookEndpointContext({ id: uuid(n), workspaceId: WS })),
});
const read = (r: Row) =>
  decryptSecret(r.envelope, webhookEndpointContext({ id: r.id, workspaceId: r.workspace_id }));

describe('VAULT_COLUMNS', () => {
  it('corresponde al esquema y toda columna es text', () => {
    const expected = [
      [erpCredentials, 'encryptedSecret'],
      [apiWebhookEndpoints, 'secretEncrypted'],
      [apiTrialBalances, 'rawRowsEncrypted'],
    ] as const;
    expect(VAULT_COLUMNS).toHaveLength(expected.length);
    expected.forEach(([table, key], i) => {
      const column = (getTableColumns(table) as Record<string, { name: string; getSQLType(): string }>)[key];
      expect(VAULT_COLUMNS[i]).toMatchObject({ table: getTableName(table), column: column.name });
      expect(column.getSQLType()).toBe('text');
    });
  });
});

describe('planReencryption', () => {
  const ctx = erpCredentialContext({ workspaceId: WS, provider: 'siigo' });

  it('v1 → v2 al configurar la semilla, y luego vigente', () => {
    const v1 = encryptSecret('s', ctx);
    expect(planReencryption(v1, ctx)).toEqual({ action: 'up_to_date' });
    vi.stubEnv('UTOPIA_VAULT_PQ_SEED', fresh());
    const plan = planReencryption(v1, ctx);
    if (plan.action !== 'reencrypt') throw new Error(plan.action);
    expect([plan.from, plan.to]).toEqual(['v1', 'v2']);
    expect(decryptSecret(plan.envelope, ctx)).toBe('s');
    expect(planReencryption(plan.envelope, ctx)).toEqual({ action: 'up_to_date' });
  });

  it('retirada v2 → v1 con la semilla sólo en _PREV', () => {
    vi.stubEnv('UTOPIA_VAULT_PQ_SEED', fresh());
    const v2 = encryptSecret('s', ctx);
    vi.stubEnv('UTOPIA_VAULT_PQ_SEED_PREV', process.env.UTOPIA_VAULT_PQ_SEED!);
    vi.stubEnv('UTOPIA_VAULT_PQ_SEED', '');
    expect(planReencryption(v2, ctx)).toMatchObject({ action: 'reencrypt', from: 'v2', to: 'v1' });
  });

  it('no toca texto sin cifrar y lanza si ninguna clave sirve', () => {
    expect(planReencryption('texto', ctx)).toEqual({ action: 'not_encrypted' });
    const env = encryptSecret('s', ctx);
    vi.stubEnv('UTOPIA_VAULT_KEY', fresh());
    expect(() => planReencryption(env, ctx)).toThrow();
  });
});

describe('reencryptColumn', () => {
  it('recorre todos los lotes, es repetible y no imprime secretos', async () => {
    const rows = [5, 3, 1, 4, 2].map((n) => webhookRow(n, `whsec_${n}`));
    vi.stubEnv('UTOPIA_VAULT_PQ_SEED', fresh());
    const { db, statements } = fakeDb(rows);
    const events: ReencryptRowEvent[] = [];
    const first = await reencryptColumn(db, WEBHOOKS, {
      dryRun: false,
      batchSize: 2,
      onRow: (e) => events.push(e),
    });
    expect(first).toMatchObject({ scanned: 5, reencrypted: 5, failed: 0 });
    for (const r of rows) {
      expect(r.envelope).toMatch(/^v2:/);
      expect(read(r)).toBe(`whsec_${Number(r.id.slice(0, 8))}`);
    }
    expect(JSON.stringify(events)).not.toMatch(/whsec_|v2:xwing/);

    statements.length = 0;
    const second = await reencryptColumn(db, WEBHOOKS, { dryRun: false, batchSize: 2 });
    expect(second).toMatchObject({ scanned: 5, reencrypted: 0, upToDate: 5 });
    expect(statements).not.toContain('UPDATE');
  });

  it('--dry-run no escribe', async () => {
    const rows = [webhookRow(1, 'a')];
    const before = rows[0].envelope;
    vi.stubEnv('UTOPIA_VAULT_PQ_SEED', fresh());
    const { db, statements } = fakeDb(rows);
    const report = await reencryptColumn(db, WEBHOOKS, { dryRun: true });
    expect(report.reencrypted).toBe(1);
    expect(statements).not.toContain('UPDATE');
    expect(rows[0].envelope).toBe(before);
  });

  it('una fila ilegible no detiene ni altera las demás', async () => {
    const lost = webhookRow(1, 'perdida');
    vi.stubEnv('UTOPIA_VAULT_KEY', fresh());
    const plain = { ...webhookRow(2, 'x'), envelope: 'sin cifrar' };
    const good = webhookRow(3, 'buena');
    vi.stubEnv('UTOPIA_VAULT_PQ_SEED', fresh());
    const lostBefore = lost.envelope;
    const report = await reencryptColumn(fakeDb([lost, plain, good]).db, WEBHOOKS, {
      dryRun: false,
    });
    expect(report).toMatchObject({ scanned: 3, reencrypted: 1, notEncrypted: 1, failed: 1 });
    expect(lost.envelope).toBe(lostBefore);
    expect(plain.envelope).toBe('sin cifrar');
    expect(read(good)).toBe('buena');
  });

  it('no pisa un secreto que la aplicación cambió entretanto', async () => {
    const rows = [webhookRow(1, 'viejo')];
    vi.stubEnv('UTOPIA_VAULT_PQ_SEED', fresh());
    const { db } = fakeDb(rows, (row) => {
      row.envelope = webhookRow(1, 'nuevo').envelope;
    });
    const report = await reencryptColumn(db, WEBHOOKS, { dryRun: false });
    expect(report).toMatchObject({ reencrypted: 0, changedMeanwhile: 1 });
    expect(read(rows[0])).toBe('nuevo');
  });

  it('erp_credentials se ata al proveedor, no al id', async () => {
    const context = erpCredentialContext({ workspaceId: WS, provider: 'siigo' });
    const rows: Row[] = [
      { id: uuid(1), workspace_id: WS, record: 'siigo', envelope: encryptSecret('{}', context) },
    ];
    vi.stubEnv('UTOPIA_VAULT_PQ_SEED', fresh());
    await reencryptColumn(fakeDb(rows).db, ERP, { dryRun: false });
    expect(decryptSecret(rows[0].envelope, context)).toBe('{}');
  });
});
