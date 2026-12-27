'use client';

import type { ReactNode } from 'react';
import { Badge, type StatusLevel } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { describeQualifications } from '@/lib/agents/financial/agents/reconcile-anchors';
import type { FinancialReport } from '@/lib/agents/financial/types';
import type { AuditReport } from '@/lib/agents/financial/audit/types';
import type { QualityAssessment } from '@/lib/agents/financial/quality/types';
import { mergeWarnings, type PipelinePhaseId } from './pipeline-resilience';
import { reportExportBlockCopy, resolveReportExportBlock } from './report-export-gate';

const COPY = {
  es: {
    ready: 'Se puede descargar',
    readyReconciled: 'Cuadra y se puede descargar',
    readyText: 'Ninguna comprobación bloquea la descarga.',
    readyReconciledText: 'Las cifras del informe coinciden con el balance de prueba.',
    blocked: 'No se puede descargar todavía',
    reasons: {
      qualifications:
        'Las cifras del informe no coinciden con el balance de prueba. No es firmable tal como está.',
      'not-emittable': 'El informe incumple las reglas de emisión.',
      'validation-failed': 'La validación contable del informe encontró errores.',
    } as Record<string, string>,
    incomplete: 'Informe incompleto, no apto para firma',
    missing: 'Faltan por generar: {parts}. El contenido de esas secciones aparece vacío.',
    regenerate: 'Genere un informe nuevo con el mismo balance para completarlas.',
    parts: {
      strategy: 'Parte II (Análisis Estratégico)',
      governance: 'Parte III (Gobierno Corporativo)',
    },
    and: ' y ',
    complete: {
      strategy: 'Completar el análisis estratégico',
      governance: 'Completar el gobierno corporativo',
    },
    warnings: 'Diferencias que debe revisar antes de firmar ({n})',
    check: 'Comprobación',
    result: 'Resultado',
    unknown: 'Sin comprobar',
    rows: {
      content: 'Contenido del informe',
      figures: 'Cifras contra el balance de prueba',
      validation: 'Validación contable del informe',
      issue: 'Reglas de emisión',
      audit: 'Revisión por especialidad',
      quality: 'Control de calidad del informe',
    },
    contentOk: 'Completo',
    contentMissing: 'Incompleto',
    balanced: 'Cuadra',
    unbalanced: 'No cuadra',
    qualified: 'Con salvedades',
    valid: 'Sin errores',
    errors: (n: number) => (n === 1 ? '1 error' : `${n} errores`),
    noBlocks: 'Sin bloqueos',
    blocks: (n: number) => (n === 1 ? '1 bloqueo' : `${n} bloqueos`),
    findings: (n: number) => (n === 1 ? '1 hallazgo' : `${n} hallazgos`),
    notDone: 'No se hizo',
    failed: 'No se pudo hacer',
    score: '{grade}, {score} de 100',
  },
  en: {
    ready: 'Ready to download',
    readyReconciled: 'It balances and is ready to download',
    readyText: 'No check blocks the download.',
    readyReconciledText: 'The report figures match the trial balance.',
    blocked: 'It cannot be downloaded yet',
    reasons: {
      qualifications:
        'The report figures do not match the trial balance. It is not signable as issued.',
      'not-emittable': 'The report breaks the issuing rules.',
      'validation-failed': 'The accounting validation of the report found errors.',
    } as Record<string, string>,
    incomplete: 'Incomplete report, not fit for signature',
    missing: 'Still missing: {parts}. Those sections are empty.',
    regenerate: 'Prepare a new report with the same trial balance to complete them.',
    parts: {
      strategy: 'Part II (Strategic Analysis)',
      governance: 'Part III (Corporate Governance)',
    },
    and: ' and ',
    complete: {
      strategy: 'Complete the strategic analysis',
      governance: 'Complete corporate governance',
    },
    warnings: 'Differences to review before signing ({n})',
    check: 'Check',
    result: 'Result',
    unknown: 'Not checked',
    rows: {
      content: 'Report contents',
      figures: 'Figures against the trial balance',
      validation: 'Accounting validation of the report',
      issue: 'Issuing rules',
      audit: 'Review by specialty',
      quality: 'Report quality control',
    },
    contentOk: 'Complete',
    contentMissing: 'Incomplete',
    balanced: 'Balances',
    unbalanced: 'Does not balance',
    qualified: 'Qualified',
    valid: 'No errors',
    errors: (n: number) => (n === 1 ? '1 error' : `${n} errors`),
    noBlocks: 'No blocks',
    blocks: (n: number) => (n === 1 ? '1 block' : `${n} blocks`),
    findings: (n: number) => (n === 1 ? '1 finding' : `${n} findings`),
    notDone: 'Not done',
    failed: 'Could not be done',
    score: '{grade}, {score} out of 100',
  },
} as const;

export interface ReportChecksProps {
  report: FinancialReport | null;
  auditReport: AuditReport | null;
  qualityReport: QualityAssessment | null;
  language: 'es' | 'en';
  missingPhases: PipelinePhaseId[];
  /** Retoma la parte que falta; `null` si no hay desde dónde hacerlo. */
  onResume: ((phase: PipelinePhaseId) => void) | null;
  auditError?: string;
  qualityError?: string;
  warnings: string[];
}

/**
 * Comprobaciones del informe terminado: si se puede descargar, qué lo impide y
 * el resultado de cada revisión. Sólo lee lo que trae el informe; lo que no se
 * comprobó se dice así.
 */
export function ReportChecks({
  report,
  auditReport,
  qualityReport,
  language,
  missingPhases,
  onResume,
  auditError,
  qualityError,
  warnings,
}: ReportChecksProps) {
  const t = COPY[language];
  const block = resolveReportExportBlock(report);
  const missing =
    missingPhases.length > 0 ? missingPhases : block?.reason === 'incomplete' ? block.missing : [];
  const reconciled = report?.niifAnalysis?.reconciliation?.clean;
  const { validation, emittability } = report ?? {};

  // Los motivos van en lista aparte, completos; aquí sólo la explicación.
  const reason = block
    ? (t.reasons[block.reason] ??
      reportExportBlockCopy(
        'details' in block ? { ...block, details: [] } : block,
        language,
        'download',
      ).title)
    : null;
  const reconciliation = report?.niifAnalysis?.reconciliation;
  const blockDetails =
    block && 'details' in block
      ? block.details
      : block?.reason === 'qualifications' && reconciliation?.deviations && reconciliation.lineGaps
        ? describeQualifications(reconciliation)
        : [];
  // El bloqueo se decide por el primer motivo; aquí se listan todos.
  const details = mergeWarnings(blockDetails, [
    ...(validation?.errors ?? []),
    ...(emittability?.blockers ?? []).map((b) => b.message),
    ...warnings,
  ]);

  const rows: Array<{
    key: keyof typeof t.rows;
    status: StatusLevel;
    label: string;
    note?: string;
  }> = [
    {
      key: 'content',
      status: missing.length ? 'danger' : 'success',
      label: missing.length ? t.contentMissing : t.contentOk,
    },
    {
      key: 'figures',
      status: reconciled === undefined ? 'neutral' : reconciled ? 'success' : 'danger',
      label:
        reconciled === undefined
          ? t.unknown
          : reconciled
            ? t.balanced
            : block?.reason === 'part-qualifications'
              ? t.qualified
              : t.unbalanced,
    },
    {
      key: 'validation',
      status: !validation ? 'neutral' : validation.ok ? 'success' : 'danger',
      label: !validation ? t.unknown : validation.ok ? t.valid : t.errors(validation.errors.length),
    },
    {
      key: 'issue',
      status: !emittability ? 'neutral' : emittability.kind === 'emittable' ? 'success' : 'danger',
      label: !emittability
        ? t.unknown
        : emittability.kind === 'emittable'
          ? t.noBlocks
          : t.blocks(emittability.blockers?.length ?? 0),
    },
    {
      key: 'audit',
      status: auditError ? 'danger' : 'neutral',
      label: auditError
        ? t.failed
        : auditReport
          ? t.findings(auditReport.consolidatedFindings?.length ?? 0)
          : t.notDone,
      note: auditError,
    },
    {
      key: 'quality',
      status: qualityError ? 'danger' : 'neutral',
      label: qualityError
        ? t.failed
        : qualityReport
          ? t.score
              .replace('{grade}', qualityReport.grade)
              .replace('{score}', String(qualityReport.overallScore))
          : t.notDone,
      note: qualityError,
    },
  ];

  const list: ReactNode = details.length > 0 && (
    <div className={block ? 'mt-3' : undefined}>
      <p className="font-medium">{t.warnings.replace('{n}', String(details.length))}</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {details.map((text, i) => (
          <li key={`${i}-${text.slice(0, 40)}`} className="whitespace-pre-wrap break-words">
            {text}
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <section className="mt-6 text-sm text-n-1000">
      {block ? (
        <div role="alert" className="bg-notice px-4 py-3">
          <h2 className="font-heading text-lg">{missing.length ? t.incomplete : t.blocked}</h2>
          <p className="mt-1 max-w-3xl leading-body">
            {missing.length
              ? `${t.missing.replace('{parts}', missing.map((p) => t.parts[p]).join(t.and))}${onResume ? '' : ` ${t.regenerate}`}`
              : reason}
          </p>
          {list}
          {missing.length > 0 && onResume && (
            <Button className="mt-3" onClick={() => onResume(missing[0])}>
              {t.complete[missing[0]]}
            </Button>
          )}
        </div>
      ) : (
        <>
          <p>
            <span className="font-medium">{reconciled ? t.readyReconciled : t.ready}.</span>{' '}
            <span className="text-n-700">{reconciled ? t.readyReconciledText : t.readyText}</span>
          </p>
          {list && (
            <div role="status" className="mt-3 bg-notice px-4 py-3">
              {list}
            </div>
          )}
        </>
      )}
      <table className="tabla mt-4 max-w-3xl">
        <thead>
          <tr>
            <th scope="col">{t.check}</th>
            <th scope="col">{t.result}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{t.rows[row.key]}</th>
              <td>
                <Badge variant="status" status={row.status}>
                  {row.label}
                </Badge>
                {row.note && <span className="mt-1 block break-words text-n-700">{row.note}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
