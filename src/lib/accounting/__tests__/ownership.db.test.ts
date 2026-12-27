// Integración contra Postgres real (ver db-harness.ts). Se omite sin
// UTOPIA_TEST_DATABASE_URL.
//
// Terceros y centros de costo de un asiento pertenecen al workspace: la FK
// sólo comprueba que existan.

import { beforeAll, describe, expect, it, vi } from 'vitest';

import { HAS_TEST_DB, makeLedger, type TestLedger } from './db-harness';

vi.mock('@/lib/kpis/cache', () => ({ invalidatePillarKpis: async () => undefined }));

describe.skipIf(!HAS_TEST_DB)('auxiliares del asiento y tenant', () => {
  let own: TestLedger;
  let other: TestLedger;

  beforeAll(async () => {
    own = await makeLedger('propio');
    other = await makeLedger('ajeno');
  }, 60_000);

  async function post(aux: { thirdPartyId?: string; costCenterId?: string }) {
    const { createEntry } = await import('@/lib/accounting/double-entry/service');
    const period = await own.period(2026, 3);
    return createEntry({
      workspaceId: own.workspaceId,
      periodId: period.id,
      entryDate: new Date('2026-03-05T12:00:00Z'),
      description: 'Prueba',
      status: 'posted',
      lines: [
        { accountId: own.acc['110505'], debit: '10.00', credit: '0', ...aux },
        { accountId: own.acc['421005'], debit: '0', credit: '10.00' },
      ],
    });
  }

  it('acepta los propios y el libro mayor los muestra', async () => {
    const { entry } = await post({ thirdPartyId: own.thirdPartyId, costCenterId: own.costCenterId });
    const { listLedgerLines } = await import('@/lib/accounting/double-entry');
    const { lines } = await listLedgerLines({ workspaceId: own.workspaceId });
    const line = lines.find((l) => l.entryId === entry.id && l.thirdParty);
    expect(line?.thirdParty?.id).toBe(own.thirdPartyId);
    expect(line?.costCenter?.id).toBe(own.costCenterId);
  });

  it('rechaza un tercero de otra empresa', async () => {
    await expect(post({ thirdPartyId: other.thirdPartyId })).rejects.toThrow(/tercero/);
  });

  it('rechaza un centro de costo de otra empresa', async () => {
    await expect(post({ costCenterId: other.costCenterId })).rejects.toThrow(/centro de costo/);
  });
});
