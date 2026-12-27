// Integración contra Postgres real (ver ../../__tests__/db-harness.ts). Se omite
// sin UTOPIA_TEST_DATABASE_URL.

import { beforeAll, describe, expect, it, vi } from 'vitest';

import { HAS_TEST_DB, makeLedger, rows, type TestLedger } from '../../__tests__/db-harness';

vi.mock('@/lib/kpis/cache', () => ({ invalidatePillarKpis: async () => undefined }));

const base = {
  isCustomer: false,
  isSupplier: true,
  isEmployee: false,
  email: null,
  phone: null,
  address: null,
  city: null,
};

describe.skipIf(!HAS_TEST_DB)('terceros y centros de costo — Postgres', () => {
  let own: TestLedger;
  let other: TestLedger;
  const service = () => import('../service');

  beforeAll(async () => {
    own = await makeLedger('aux');
    other = await makeLedger('aux-ajeno');
  }, 60_000);

  it('crea, busca por documento o nombre y no repite', async () => {
    const s = await service();
    const nit = { ...base, identificationType: 'NIT' as const, identification: '900.373.913-4', legalName: 'Papelería 100% Sur' };
    const tp = await s.createThirdParty(own.workspaceId, nit);
    expect(tp).toMatchObject({ identification: '900373913', verificationDigit: '4', active: true });
    for (const search of ['900.373', '900373913-4', 'papeler', '100%']) {
      const found = await s.listThirdParties(own.workspaceId, { search });
      expect(found.rows.map((r) => r.id)).toEqual([tp.id]);
    }
    await expect(s.createThirdParty(own.workspaceId, nit)).rejects.toMatchObject({ code: 'duplicate' });
    expect((await s.listThirdParties(other.workspaceId, { search: 'papeler' })).rows).toEqual([]);
    expect(await s.listThirdParties(own.workspaceId, { limit: 1 })).toMatchObject({ truncated: true });
  });

  it('no deja tocar los de otra empresa', async () => {
    const s = await service();
    await expect(
      s.updateThirdParty(own.workspaceId, other.thirdPartyId, { legalName: 'X' }),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      s.updateCostCenter(own.workspaceId, other.costCenterId, { active: false }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('desactivado sale de la búsqueda y se puede reactivar', async () => {
    const s = await service();
    const cc = await s.createCostCenter(own.workspaceId, { code: 'tienda-1', name: 'Tienda' });
    expect(cc.code).toBe('TIENDA-1');
    await expect(s.createCostCenter(own.workspaceId, { code: 'TIENDA-1', name: 'Otra' })).rejects.toMatchObject({ code: 'duplicate' });
    await expect(s.updateCostCenter(own.workspaceId, cc.id, { code: 'ADM' })).rejects.toMatchObject({ code: 'duplicate' });
    await s.updateCostCenter(own.workspaceId, cc.id, { active: false });
    expect((await s.listCostCenters(own.workspaceId, { search: 'tienda' })).rows).toEqual([]);
    expect((await s.listCostCenters(own.workspaceId, { search: 'tienda', includeInactive: true })).rows).toHaveLength(1);
    expect((await s.updateCostCenter(own.workspaceId, cc.id, { active: true })).active).toBe(true);
  });

  it('una venta y una compra se contabilizan; después el documento y el código no cambian', async () => {
    const s = await service();
    const { createEntry } = await import('../../double-entry/service');
    const period = await own.period(2026, 5);
    await createEntry({
      workspaceId: own.workspaceId,
      periodId: period.id,
      entryDate: new Date('2026-05-04T00:00:00Z'),
      description: 'Venta',
      status: 'posted',
      lines: [
        { accountId: own.acc['130505'], thirdPartyId: own.thirdPartyId, debit: '10.00', credit: '0' },
        { accountId: own.acc['413505'], costCenterId: own.costCenterId, debit: '0', credit: '10.00' },
      ],
    });
    await expect(
      s.updateThirdParty(own.workspaceId, own.thirdPartyId, { identificationType: 'CC', identification: '1020304050' }),
    ).rejects.toMatchObject({ code: 'has_movements' });
    await expect(s.updateCostCenter(own.workspaceId, own.costCenterId, { code: 'ADM2' })).rejects.toMatchObject({ code: 'has_movements' });
    // El mismo documento, escrito de otra forma, no es un cambio.
    expect(
      (await s.updateThirdParty(own.workspaceId, own.thirdPartyId, { identification: '800.197.268-4', legalName: 'Nuevo nombre' })).legalName,
    ).toBe('Nuevo nombre');
  });

  it('los saldos iniciales entran aunque falten terceros, y enlazan los que existen', async () => {
    const { importOpeningBalance } = await import('../../opening-balance');
    const period = await own.period(2026, 1);
    const res = await importOpeningBalance({
      workspaceId: own.workspaceId,
      periodId: period.id,
      entryDate: new Date('2026-01-01T00:00:00Z'),
      lines: [
        { accountCode: '111005', debitBalance: '700.00', creditBalance: '0' },
        { accountCode: '130505', debitBalance: '300.00', creditBalance: '0', thirdPartyDocument: '800.197.268-4' },
        { accountCode: '152405', debitBalance: '500.00', creditBalance: '0', costCenterCode: 'adm' },
        { accountCode: '220505', debitBalance: '0', creditBalance: '400.00', thirdPartyDocument: '123' },
        { accountCode: '311505', debitBalance: '0', creditBalance: '1100.00' },
      ],
    });
    expect(res.linesInserted).toBe(5);
    expect(res.warnings.join(' ')).toMatch(/2 líneas.*111005, 220505/);
    const { sql } = await import('drizzle-orm');
    const linked = await rows<{ code: string; tp: string | null; cc: string | null }>(sql`
      SELECT a.code, l.third_party_id AS tp, l.cost_center_id AS cc
      FROM journal_lines l JOIN chart_of_accounts a ON a.id = l.account_id
      WHERE l.entry_id = ${res.entryId} ORDER BY a.code`);
    expect(linked.find((l) => l.code === '130505')?.tp).toBe(own.thirdPartyId);
    expect(linked.find((l) => l.code === '152405')?.cc).toBe(own.costCenterId);
    expect(linked.find((l) => l.code === '220505')?.tp).toBeNull();
  });

  it('el cierre anual cancela un ingreso que entró sin centro de costo', async () => {
    const { importOpeningBalance } = await import('../../opening-balance');
    const { generateClosingEntry } = await import('@/lib/workflows/monthly-close/steps/closing-entry');
    const L = await makeLedger('aux-cierre');
    const june = await L.period(2025, 6);
    await importOpeningBalance({
      workspaceId: L.workspaceId,
      periodId: june.id,
      entryDate: new Date('2025-06-01T00:00:00Z'),
      lines: [
        { accountCode: '110505', debitBalance: '900.00', creditBalance: '0' },
        { accountCode: '413505', debitBalance: '0', creditBalance: '900.00' },
      ],
    });
    const closing = await L.period(2025, 13);
    const res = await generateClosingEntry({ workspaceId: L.workspaceId, periodId: closing.id, runId: 'r' });
    expect(res).toMatchObject({ netResultCop: '900.00', retainedEarningsAccountCode: '360505' });
  });

  it('un asiento manual sin el tercero exigido se sigue rechazando', async () => {
    const { createEntry } = await import('../../double-entry/service');
    const period = await own.period(2026, 6);
    await expect(
      createEntry({
        workspaceId: own.workspaceId,
        periodId: period.id,
        entryDate: new Date('2026-06-04T00:00:00Z'),
        description: 'Venta',
        sourceType: 'opening',
        lines: [
          { accountId: own.acc['130505'], debit: '10.00', credit: '0' },
          { accountId: own.acc['311505'], debit: '0', credit: '10.00' },
        ],
      }),
    ).rejects.toThrow(/requiere tercero/);
  });
});
