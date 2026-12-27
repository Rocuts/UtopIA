// Integración contra Postgres real (ver src/lib/accounting/__tests__/db-harness.ts).
// Se omite sin UTOPIA_TEST_DATABASE_URL.
//
// Lo que el fake de las pruebas de ruta no puede probar: que la clave primaria
// y el "UPDATE ... WHERE title = <token>" dejan pasar a UN solo generador
// cuando varias conexiones compiten de verdad, y que el resultado reutilizado
// sobrevive al viaje por jsonb.

import { beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';

import { HAS_TEST_DB } from '@/lib/accounting/__tests__/db-harness';
import type { AuditReport } from '@/lib/agents/financial/audit/types';
import { auditGenerationSlotId, type AuditGenerationKey } from '../audit-result-version';

const audit = (run: number): AuditReport => ({
  company: { name: 'Empresa Prueba SAS', nit: '900123456-8', fiscalPeriod: '2025' },
  auditorResults: [{
    domain: 'niif', auditorName: 'Auditor NIIF', complianceScore: 87.5, findings: [],
    summary: 'ñ — acentos', fullContent: '', failed: false,
  }],
  overallScore: run,
  opinionType: 'con_salvedades',
  opinionText: '',
  consolidatedFindings: [],
  findingCounts: { critico: 0, alto: 1, medio: 0, bajo: 0, informativo: 0 },
  executiveSummary: '',
  consolidatedReport: '# Dictámenes',
  generatedAt: '2026-12-27T00:00:00.000Z',
});

describe.skipIf(!HAS_TEST_DB)('generación idempotente de las Partes IV/V — Postgres', () => {
  let workspaceId: string;

  beforeAll(async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const { getDb } = await import('@/lib/db/client');
    const { workspaces } = await import('@/lib/db/schema');
    const [w] = await getDb().insert(workspaces).values({ name: `idem-${Date.now()}` }).returning();
    workspaceId = w.id;
  }, 60_000);

  const newKey = (): AuditGenerationKey => ({
    part: 'iv', reportRef: { reportId: randomUUID(), reportHash: 'a'.repeat(64) }, auditRef: null, language: 'es',
  });

  it('ocho solicitudes simultáneas: una generación, un resultado, todas con la misma referencia', async () => {
    const { generateOrReuseAuditResult } = await import('../audit-result-idempotency');
    const key = newKey();
    let runs = 0;
    const generate = async () => {
      runs += 1;
      await new Promise((r) => setTimeout(r, 300));
      return audit(runs);
    };
    const all = await Promise.all(Array.from({ length: 8 }, () => generateOrReuseAuditResult<AuditReport>({
      workspaceId, key, regenerate: false, generate, maxDurationSeconds: 300, waitSeconds: 20,
    })));
    expect(runs).toBe(1);
    expect(all.filter((o) => o.kind === 'generated')).toHaveLength(1);
    const reused = all.filter((o) => o.kind === 'reused');
    expect(reused).toHaveLength(7);
    expect(new Set(reused.map((o) => o.ref.resultId)).size).toBe(1);
    expect(reused[0].result).toEqual(audit(1));
  }, 30_000);

  it('una reserva vencida la releva exactamente una de varias; una vigente, ninguna', async () => {
    const { claimAuditSlot, readAuditSlot, releaseAuditSlot } = await import('../audit-result-slot');
    const slotId = auditGenerationSlotId(workspaceId, newKey());
    const dead = await claimAuditSlot({ workspaceId, slotId, current: null, leaseMs: -1 });
    expect(dead).not.toBeNull();
    expect(await claimAuditSlot({ workspaceId, slotId, current: null, leaseMs: 1000 })).toBeNull();
    const current = await readAuditSlot(workspaceId, slotId);
    const claims = await Promise.all(Array.from({ length: 5 }, () =>
      claimAuditSlot({ workspaceId, slotId, current, leaseMs: 60_000 })));
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await releaseAuditSlot({ workspaceId, slotId, token: dead!, result: null })).toBe(false);
    expect((await readAuditSlot(workspaceId, slotId))!.leaseExpiresAt).toBeGreaterThan(Date.now());
  });

  it('la reserva no se lee desde otro workspace', async () => {
    const { claimAuditSlot, readAuditSlot } = await import('../audit-result-slot');
    const { getDb } = await import('@/lib/db/client');
    const { reports } = await import('@/lib/db/schema');
    const slotId = auditGenerationSlotId(workspaceId, newKey());
    await claimAuditSlot({ workspaceId, slotId, current: null, leaseMs: 1000 });
    expect(await readAuditSlot(randomUUID(), slotId)).toBeNull();
    expect(await getDb().select({ id: reports.id }).from(reports).where(eq(reports.id, slotId))).toHaveLength(1);
  });
});
