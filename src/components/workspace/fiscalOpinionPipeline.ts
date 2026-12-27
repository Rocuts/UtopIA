import type { AuditReport } from '@/lib/agents/financial/audit/types';
import { readReportRef } from '@/lib/reports/report-ref';
import type { IntakePipeline } from './intake/intakePipeline';

/**
 * Solicitud del dictamen de revisoría fiscal para el informe en pantalla, o
 * `null` si no se puede pedir por referencia: el servidor sólo dictamina la
 * versión que guardó y la Parte IV completa que la examinó.
 */
export function buildFiscalOpinionPipeline(
  report: unknown,
  auditReport: AuditReport | null | undefined,
  language: 'es' | 'en',
): IntakePipeline | null {
  const reportRef = readReportRef(report);
  if (!reportRef) return null;
  // Una auditoría en pantalla que no quedó completa no se omite en silencio.
  if (auditReport && !(auditReport.auditComplete && auditReport.auditRef)) return null;
  return {
    endpoint: '/api/fiscal-audit-opinion',
    body: { reportRef, language, ...(auditReport ? { auditRef: auditReport.auditRef } : {}) },
  };
}
