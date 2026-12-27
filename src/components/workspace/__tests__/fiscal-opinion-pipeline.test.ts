import { describe, expect, it } from 'vitest';
import { attachServerVersion, type ReportProvenance } from '@/lib/reports/report-ref';
import type { AuditReport } from '@/lib/agents/financial/audit/types';
import { buildFiscalOpinionPipeline } from '../fiscalOpinionPipeline';

const REF = { reportId: '0b9c7d1e-2f3a-4b5c-8d6e-7f8091a2b3c4', reportHash: 'a'.repeat(64) };
const auditRef = { resultId: '5c1d7e2f-3a4b-4c5d-8e6f-708190000000', resultHash: 'b'.repeat(64) };
const report = attachServerVersion({ consolidatedReport: 'TEXTO' }, REF as ReportProvenance);
const audit = (over: Partial<AuditReport>) => ({ auditRef, auditComplete: true, ...over }) as AuditReport;

describe('buildFiscalOpinionPipeline', () => {
  it('viajan sólo las referencias', () => {
    expect(buildFiscalOpinionPipeline(report, audit({}), 'es')).toEqual({
      endpoint: '/api/fiscal-audit-opinion',
      body: { reportRef: REF, auditRef, language: 'es' },
    });
    expect(buildFiscalOpinionPipeline(report, null, 'en')?.body).toEqual({ reportRef: REF, language: 'en' });
  });

  it('sin versión guardada o con una auditoría incompleta no se ofrece', () => {
    expect(buildFiscalOpinionPipeline({ consolidatedReport: 'TEXTO' }, null, 'es')).toBeNull();
    expect(buildFiscalOpinionPipeline(null, null, 'es')).toBeNull();
    expect(buildFiscalOpinionPipeline(report, audit({ auditComplete: false }), 'es')).toBeNull();
    expect(buildFiscalOpinionPipeline(report, audit({ auditRef: undefined }), 'es')).toBeNull();
  });
});
