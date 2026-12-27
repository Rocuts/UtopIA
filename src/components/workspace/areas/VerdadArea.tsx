'use client';

/**
 * Auditoría: las comprobaciones del último balance y los hallazgos que dejó la
 * auditoría del informe, con su estado.
 *
 * Nada se da por bueno sin medirlo: una comprobación sin periodo comparativo o
 * sin informe en este navegador es N/D con su motivo (auditorías ratios-kpis-01
 * y ratios-kpis-12).
 */
import { useEffect, useState } from 'react';
import { Badge, type StatusLevel } from '@/components/ui/Badge';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { equationGap } from '@/components/workspace/shell/EquationBar';
import { useLanguage } from '@/context/LanguageContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useAncoraView } from '@/hooks/useAncoraView';
import type {
  AuditOpinionType,
  AuditReport,
  FindingSeverity,
} from '@/lib/agents/financial/audit/types';
import { formatCop } from '@/lib/charts/format';
import { getRegulatoryHealth, type LiveKpiValue } from '@/lib/kpis/live';
import { AreaTable, type AreaTableRow } from './shared/AreaTable';
import { TextLink, BalanceUnread, UploadBalanceLink } from './shared/links';

const SEVERITY: Record<FindingSeverity, { es: string; en: string; status: StatusLevel }> = {
  critico: { es: 'Crítico', en: 'Critical', status: 'danger' },
  alto: { es: 'Alto', en: 'High', status: 'danger' },
  medio: { es: 'Medio', en: 'Medium', status: 'warning' },
  bajo: { es: 'Bajo', en: 'Low', status: 'neutral' },
  informativo: { es: 'Informativo', en: 'Informational', status: 'neutral' },
};

const OPINION: Record<AuditOpinionType, { es: string; en: string }> = {
  favorable: { es: 'sin salvedades', en: 'unqualified' },
  con_salvedades: { es: 'con salvedades', en: 'qualified' },
  desfavorable: { es: 'desfavorable', en: 'adverse' },
  abstension: { es: 'abstención', en: 'disclaimer' },
  no_emitida: { es: 'no emitida', en: 'not issued' },
};

export function VerdadArea() {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const ds = t.elite.dataStatus;
  const nd = ds.notAvailable;
  const { view, loading, failed } = useAncoraView();
  const { lastCompletedReport } = useWorkspace();
  const { niif, meta } = view;

  // Sin balance, sólo una auditoría COMPLETA guardada puede dar un puntaje.
  const [regulatory, setRegulatory] = useState<LiveKpiValue | null>(null);
  useEffect(() => {
    if (view.hasData) return;
    let cancelled = false;
    getRegulatoryHealth()
      .then((r) => {
        if (!cancelled) setRegulatory(r);
      })
      .catch(() => {
        if (!cancelled) setRegulatory(null);
      });
    return () => {
      cancelled = true;
    };
  }, [view.hasData]);

  const compliance = view.hasData ? null : (regulatory?.value ?? null);
  const score = view.derived.scoreNiif ?? compliance;

  // El detalle de los controles viaja con el informe guardado en el navegador;
  // si las cifras vinieron del servidor, sólo se conoce el puntaje.
  const ancora = lastCompletedReport?.report.ancora;
  const checks = view.hasData && ancora?.periodos.actual === meta.periodoActual ? ancora.checks : null;
  const noDetail = view.hasData
    ? es ? 'El detalle está en el navegador donde se generó el informe.' : 'The detail is in the browser where the report was generated.'
    : es ? 'Un informe NIIF.' : 'An IFRS report.';
  const noPrior = es ? 'Un periodo comparativo.' : 'A comparative period.';

  const equation = (id: string, period: string, gap: number | null, missing: string): AreaTableRow => ({
    id,
    name: es ? `Ecuación patrimonial ${period}` : `Accounting equation ${period}`,
    value:
      gap === null ? nd : gap === 0 ? (es ? 'Cuadra' : 'Balances') : `${es ? 'Diferencia' : 'Off by'} ${formatCop(gap, language)}`,
    tone: gap === null ? 'muted' : gap === 0 ? 'ok' : 'bad',
    cells: [
      es ? 'Activo contra pasivo más patrimonio.' : 'Assets against liabilities plus equity.',
      gap === null ? missing : null,
    ],
  });
  const check = (
    id: string,
    name: string,
    pass: boolean | null,
    words: { ok: string; bad: string },
    compares: string,
    missing: string,
  ): AreaTableRow => ({
    id,
    name,
    value: pass === null ? nd : pass ? words.ok : words.bad,
    tone: pass === null ? 'muted' : pass ? 'ok' : 'bad',
    cells: [compares, pass === null ? missing : null],
  });

  const rows: AreaTableRow[] = [
    equation(
      'equation',
      meta.periodoActual,
      equationGap(niif.activos, niif.pasivos, niif.patrimonio),
      es ? 'Un balance cargado.' : 'A loaded trial balance.',
    ),
    equation(
      'equation-prev',
      meta.periodoComparativo ?? (es ? 'del periodo anterior' : 'of the previous period'),
      equationGap(niif.activosPrev, niif.pasivosPrev, niif.patrimonioPrev),
      noPrior,
    ),
    check(
      'cash',
      es ? 'Flujo de efectivo' : 'Cash flow',
      checks && meta.periodoComparativo ? checks.efeReconcilia === 'ok' : null,
      { ok: es ? 'Concilia' : 'Reconciles', bad: es ? 'No concilia' : 'Does not reconcile' },
      es ? 'Efectivo inicial más variación, contra el efectivo final.' : 'Opening cash plus change, against closing cash.',
      view.hasData && !meta.periodoComparativo ? noPrior : noDetail,
    ),
    check(
      'income-tax',
      es ? 'Gasto de impuesto de renta' : 'Income tax expense',
      checks ? checks.alertaA5 === 'inactiva' : null,
      { ok: es ? 'Sin alerta' : 'No alert', bad: es ? 'Revisar' : 'Review' },
      es ? 'Que el grupo 54 registre gasto cuando el periodo dio utilidad.' : 'That group 54 shows an expense when the period had a profit.',
      noDetail,
    ),
    check(
      'returns',
      es ? 'Devoluciones en ventas' : 'Sales returns',
      checks ? checks.alertaDev === 'inactiva' : null,
      { ok: es ? 'Sin alerta' : 'No alert', bad: es ? 'Revisar' : 'Review' },
      es ? 'Que no pasen del 1% de los ingresos.' : 'That they do not exceed 1% of revenue.',
      noDetail,
    ),
    {
      id: 'score',
      name: compliance !== null ? ds.verdad.complianceLabel : ds.verdad.scoreNiifLabel,
      value: score === null ? nd : `${Math.round(score)}/100`,
      cells: [
        compliance !== null
          ? es ? 'Normas, impuestos, aspectos legales y hallazgos.' : 'Standards, taxes, legal matters and findings.'
          : es ? 'Suma ponderada de las comprobaciones que se pudieron medir.' : 'Weighted sum of the checks that could be measured.',
        score === null ? ds.verdad.scoreReason : null,
      ],
      total: true,
    },
  ];

  return (
    <div data-modulo="verdad">
      <SectionHeader
        titleAs="h1"
        title={es ? 'Auditoría' : 'Audit'}
        subtitle={
          view.hasData ? (
            [meta.empresa, meta.periodoActual].filter(Boolean).join(', ')
          ) : loading ? (
            <span role="status">{es ? 'Buscando el último balance.' : 'Looking for the latest balance.'}</span>
          ) : failed ? (
            <BalanceUnread language={language} />
          ) : (
            <span role="status">
              {es
                ? 'Sin datos de su empresa. Las comprobaciones se hacen sobre el informe NIIF de su balance.'
                : 'No data from your company. The checks run on the IFRS report of your trial balance.'}
            </span>
          )
        }
        actions={!view.hasData && !loading && !failed && <UploadBalanceLink />}
      />

      <div className="mt-8">
        <AreaTable
          caption={es ? 'Comprobaciones del balance' : 'Balance checks'}
          columns={
            es
              ? ['Comprobación', 'Resultado', 'Qué se compara', 'Qué falta']
              : ['Check', 'Result', 'What is compared', 'What is missing']
          }
          rows={rows}
        />
      </div>

      <section aria-labelledby="verdad-hallazgos" className="mt-12">
        <h2 id="verdad-hallazgos" className="font-heading text-xl text-n-1000">
          {es ? 'Hallazgos de la auditoría' : 'Audit findings'}
        </h2>
        <Findings audit={lastCompletedReport?.auditReport ?? null} es={es} />
      </section>

      <section aria-labelledby="verdad-dictamenes" className="mt-12 max-w-3xl">
        <h2 id="verdad-dictamenes" className="font-heading text-xl text-n-1000">{ds.verdad.opinionsTitle}</h2>
        <p className="mt-2 text-md leading-normal text-n-700">
          {ds.verdad.opinionsEmpty}{' '}
          <TextLink href="/workspace/verdad/dictamenes">{es ? 'Ver qué se necesita' : 'See what is needed'}</TextLink>
        </p>
      </section>
    </div>
  );
}

function Findings({ audit, es }: { audit: AuditReport | null; es: boolean }) {
  if (!audit) {
    return (
      <p className="mt-2 max-w-3xl text-md leading-normal text-n-700">
        {es
          ? 'No hay una auditoría guardada en este navegador. Se ejecuta al generar el informe NIIF.'
          : 'There is no audit stored in this browser. It runs when the IFRS report is generated.'}
      </p>
    );
  }
  const findings = audit.consolidatedFindings ?? [];
  const lang = es ? 'es' : 'en';
  const opinion = OPINION[audit.opinionType]?.[lang];
  return (
    <>
      <p className="mt-2 max-w-3xl text-md leading-normal text-n-700">
        {opinion && (es ? `Opinión de la auditoría automática: ${opinion}. ` : `Automated audit opinion: ${opinion}. `)}
        {audit.coverage?.partial &&
          (es
            ? `Revisión parcial, ${audit.coverage.completed} de ${audit.coverage.total} frentes. `
            : `Partial review, ${audit.coverage.completed} of ${audit.coverage.total} areas. `)}
        {es ? 'No reemplaza el dictamen firmado por el revisor fiscal.' : 'It does not replace the opinion signed by the statutory auditor.'}
      </p>
      {findings.length === 0 ? (
        <p className="mt-2 text-md text-n-1000">
          {es ? 'La auditoría no registró hallazgos.' : 'The audit recorded no findings.'}
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-labelledby="verdad-hallazgos">
          <table className="tabla min-w-[46rem]">
            <thead>
              <tr>
                <th scope="col" className="w-28">{es ? 'Gravedad' : 'Severity'}</th>
                <th scope="col">{es ? 'Hallazgo' : 'Finding'}</th>
                <th scope="col" className="w-44">{es ? 'Norma' : 'Standard'}</th>
                <th scope="col" className="w-[30%]">{es ? 'Qué hacer' : 'What to do'}</th>
              </tr>
            </thead>
            <tbody>
              {findings.map((f, i) => {
                const severity = SEVERITY[f.severity];
                return (
                  <tr key={`${f.code}-${i}`}>
                    <td>
                      <Badge variant="status" status={severity?.status ?? 'neutral'}>
                        {severity?.[lang] ?? f.severity}
                      </Badge>
                    </td>
                    <th scope="row">
                      <span className="font-semibold">{f.title}</span>
                      <span className="mt-0.5 block text-n-700">{f.description}</span>
                    </th>
                    <td className="text-n-700">{f.normReference}</td>
                    <td className="text-n-700">{f.recommendation}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
