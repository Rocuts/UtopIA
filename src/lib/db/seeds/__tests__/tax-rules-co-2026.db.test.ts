// Siembra contra Postgres real: antes fallaba siempre (`ON CONFLICT ON
// CONSTRAINT` sobre un índice) y (NULL, code) no choca en el índice único.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';

import { HAS_TEST_DB } from '@/lib/accounting/__tests__/db-harness';
import { getDb } from '@/lib/db/client';
import { BUILT_IN_RULES, seedTaxRulesCo2026 } from '../tax-rules-co-2026';

describe.skipIf(!HAS_TEST_DB)('seedTaxRulesCo2026', () => {
  beforeAll(() => void vi.spyOn(console, 'log').mockImplementation(() => {}));
  afterAll(() => vi.restoreAllMocks());

  it('repetirla no duplica reglas y corrige una fila alterada', async () => {
    const db = getDb();
    const codigo = BUILT_IN_RULES[0].code;
    await seedTaxRulesCo2026();
    await db.execute(sql`update tax_rules set is_active = false where workspace_id is null and code = ${codigo}`);
    await seedTaxRulesCo2026();

    const { rows } = await db.execute<{ code: string; n: number; activa: boolean }>(
      sql`select code, count(*)::int as n, bool_and(is_active) as activa
            from tax_rules where workspace_id is null group by code`,
    );
    const porCodigo = new Map(rows.map((r) => [r.code, r]));
    for (const r of BUILT_IN_RULES) expect(porCodigo.get(r.code), r.code).toMatchObject({ n: 1 });
    expect(porCodigo.get(codigo)?.activa).toBe(true);
  }, 60_000);
});
