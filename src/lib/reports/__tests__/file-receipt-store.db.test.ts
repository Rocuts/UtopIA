// Integración contra Postgres real (ver src/lib/accounting/__tests__/db-harness.ts).
// Se omite sin UTOPIA_TEST_DATABASE_URL.
//
// Recibos de emisión en `reports`: que el recibo firmado sobrevive a jsonb, que
// la clave primaria resuelve los choques de huella y que la consulta pública la
// usa como índice.

import { createHash, randomBytes } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';

import { HAS_TEST_DB } from '@/lib/accounting/__tests__/db-harness';
import { fileReceiptId } from '../file-receipt';
import { FINANCIAL_FILE_RECEIPT_KIND, lookupFileReceipt, registerIssuedFile } from '../file-receipt-store';

describe.skipIf(!HAS_TEST_DB)('recibo de emisión — Postgres', () => {
  let W1: string;
  let W2: string;

  beforeAll(async () => {
    const { getDb } = await import('@/lib/db/client');
    const { workspaces } = await import('@/lib/db/schema');
    const [a] = await getDb().insert(workspaces).values({ name: `recibo-a-${Date.now()}` }).returning();
    const [b] = await getDb().insert(workspaces).values({ name: `recibo-b-${Date.now()}` }).returning();
    W1 = a.id;
    W2 = b.id;
  }, 60_000);
  beforeEach(() => {
    vi.stubEnv('UTOPIA_SIGNING_SEED', randomBytes(32).toString('base64'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.unstubAllEnvs());

  const issued = () => {
    const bytes = randomBytes(64);
    return {
      sha: createHash('sha256').update(bytes).digest('hex'),
      file: {
        workspaceId: W1,
        reportId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
        reportHash: 'ab'.repeat(32),
        fileFormat: 'pdf' as const,
        bytes,
        draft: false,
      },
    };
  };

  it('guarda, relee y verifica el recibo; una huella no emitida no existe', async () => {
    const { sha, file } = issued();
    expect(await registerIssuedFile(file)).toBe('registered');
    const found = await lookupFileReceipt(sha);
    expect(found).toMatchObject({
      ok: true,
      stored: { state: 'valid', signed: { declaration: { fileSha256: sha, fileSize: 64 } } },
    });
    expect(await lookupFileReceipt('0'.repeat(64))).toEqual({ ok: false, reason: 'not_found' });
  });

  it('diez registros simultáneos de la misma huella dejan un recibo; otro workspace no la ocupa', async () => {
    const { sha, file } = issued();
    const outcomes = await Promise.all(Array.from({ length: 10 }, () => registerIssuedFile(file)));
    expect(new Set(outcomes)).toEqual(new Set(['registered']));
    expect(await registerIssuedFile({ ...file, workspaceId: W2 })).toBe('unavailable');
    const { getDb } = await import('@/lib/db/client');
    const { reports } = await import('@/lib/db/schema');
    const rows = await getDb().select({ workspaceId: reports.workspaceId }).from(reports).where(eq(reports.id, fileReceiptId(sha)));
    expect(rows).toEqual([{ workspaceId: W1 }]);
  });

  it('la consulta pública puede resolverse por la clave primaria', async () => {
    const { getDb } = await import('@/lib/db/client');
    const { reports } = await import('@/lib/db/schema');
    const plan = await getDb().transaction(async (tx) => {
      // La tabla de prueba es pequeña: sin esto el planificador prefiere recorrerla.
      await tx.execute(sql`set local enable_seqscan = off`);
      const query = tx
        .select({ data: reports.data })
        .from(reports)
        .where(and(eq(reports.id, fileReceiptId('0'.repeat(64))), eq(reports.kind, FINANCIAL_FILE_RECEIPT_KIND)))
        .limit(1);
      return JSON.stringify(await tx.execute(sql`explain ${query}`));
    });
    expect(plan).toContain('Index Scan using reports_pkey');
  });
});
