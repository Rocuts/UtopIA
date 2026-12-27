import { describe, expect, it } from 'vitest';

import type { AuditReport } from '@/lib/agents/financial/audit/types';
import { canonicalHash } from '../canonical';
import {
  auditGenerationSlotId,
  auditResultAnswers,
  buildAuditResultVersion,
  verifyAuditResultVersion,
  type AuditGenerationKey,
  type AuditResultData,
} from '../audit-result-version';

const W = '11111111-1111-4111-8111-111111111111';
const key: AuditGenerationKey = {
  part: 'iv',
  reportRef: { reportId: '0b9c7d1e-2f3a-4b5c-8d6e-7f8091a2b3c4', reportHash: 'a'.repeat(64) },
  auditRef: null,
  language: 'es',
};
const result = {
  auditorResults: [{ domain: 'niif', failed: false }], consolidatedReport: '# Dictámenes',
} as unknown as AuditReport;

/** Mismo sobre con otros campos y su huella recalculada: íntegro, pero emitido de otra forma. */
function reissued(patch: Partial<AuditResultData>): AuditResultData {
  const { resultHash: _hash, ...envelope } = { ...buildAuditResultVersion({ ...key, result }), ...patch };
  void _hash;
  return { ...envelope, resultHash: canonicalHash(envelope) };
}

describe('identidad de una generación de las Partes IV/V', () => {
  it('un resultado de otro contrato (o anterior a declararlo) es íntegro pero no se reutiliza', () => {
    expect(auditResultAnswers(reissued({}), key)).toBe(true);
    for (const patch of [
      { auditContractVersion: 'dictamenes-otra' }, { auditContractVersion: undefined }, { contractVersion: 'informe-otro' },
    ]) {
      const data = reissued(patch);
      expect(verifyAuditResultVersion(data).ok).toBe(true);
      expect(auditResultAnswers(data, key)).toBe(false);
    }
  });

  it('cada elemento de la identidad cambia la reserva; el id es un UUID estable', () => {
    const auditRef = { resultId: W, resultHash: 'b'.repeat(64) };
    const ids = [
      auditGenerationSlotId(W, key),
      auditGenerationSlotId(W.replace(/1/g, '2'), key),
      auditGenerationSlotId(W, { ...key, language: 'en' }),
      auditGenerationSlotId(W, { ...key, reportRef: { ...key.reportRef, reportHash: 'c'.repeat(64) } }),
      auditGenerationSlotId(W, { ...key, part: 'v' }),
      auditGenerationSlotId(W, { ...key, part: 'v', auditRef }),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(auditGenerationSlotId(W, { ...key })).toBe(ids[0]);
  });
});
