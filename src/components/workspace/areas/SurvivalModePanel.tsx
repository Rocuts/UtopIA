'use client';

/**
 * Caja y contingencias: formulario, avance y resultado de
 * `POST /api/escudo-survival` (hook `useEscudoSurvival`).
 *
 * El tipo societario decide si la reserva legal es obligatoria: en S.A.
 * (Art. 452 C.Co.) y Ltda. (Art. 371 C.Co.) lo es; en la S.A.S. sólo si los
 * estatutos la prevén (Supersociedades 220-069664/2017). Llega por props o del
 * formulario; sin él no se afirma obligatoriedad.
 */

import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { DueDates } from '@/components/workspace/escudo/DueDates';
import { FiscalFigures } from '@/components/workspace/escudo/FiscalFigures';
import {
  Expandable,
  List,
  MarkdownReport,
  STACKED,
  nd,
  Notice,
  ReportSection,
} from '@/components/workspace/escudo/report-ui';
import {
  BalanceFile,
  Field,
  FIELD,
  readyBalance,
  RunError,
  RunProgress,
} from '@/components/workspace/escudo/run-ui';
import {
  CashPaymentsSection,
  DividendSection,
  ReserveSection,
  RetentionSection,
  TetSection,
} from '@/components/workspace/escudo/SurvivalReading';
import { useDocumentExtraction } from '@/components/workspace/intake/useDocumentExtraction';
import { useLanguage } from '@/context/LanguageContext';
import { formatCOP, useEscudoSurvival } from '@/hooks/useEscudoSurvival';
import type { EscudoSurvivalProgressStage } from '@/lib/agents/financial/escudo-survival/types';
import { cn } from '@/lib/utils';

const STAGES: readonly EscudoSurvivalProgressStage[] = [
  'preprocessing',
  'fiscal_anchor',
  'tet',
  'retention',
  'antiDian',
  'reserve',
  'dividend',
  'synthesis',
  'validation',
];

const ENTITY_TYPES = [
  ['SAS', 'S.A.S.'],
  ['S.A.', 'S.A.'],
  ['Ltda.', 'Ltda.'],
] as const;

export interface SurvivalModePanelProps {
  /** Tipo societario ya conocido (SAS, S.A., Ltda.). */
  entityType?: string | null;
  /** S.A.S.: `true` si los estatutos prevén la reserva legal. */
  bylawsRequireLegalReserve?: boolean | null;
}

export function SurvivalModePanel({
  entityType: entityTypeProp = null,
  bylawsRequireLegalReserve: bylawsProp = null,
}: SurvivalModePanelProps = {}) {
  const { t, language } = useLanguage();
  const { state, start, cancel, reset } = useEscudoSurvival();
  const extraction = useDocumentExtraction();
  const survival = t.elite.areas.escudo.modes.supervivenciaElite;
  const anchorT = t.elite.areas.escudo.fiscalAnchor;
  const form = t.elite.areas.escudo.companyForm;

  const [companyName, setCompanyName] = useState('');
  const [companyNit, setCompanyNit] = useState('');
  const [entityType, setEntityType] = useState<string>(entityTypeProp ?? '');
  const [bylaws, setBylaws] = useState(bylawsProp === true);
  const isSas = entityType.toUpperCase().replace(/[^A-Z]/g, '') === 'SAS';
  // Sólo se reenvía lo que se conoce: sin tipo societario → null (N/D).
  const legalEntity = {
    entityType: entityType || null,
    bylawsRequireLegalReserve: isSas ? bylaws : null,
  };
  const rawData = readyBalance(extraction.state);

  const run = () => {
    if (!rawData.trim()) return;
    start({
      rawData,
      company: {
        name: companyName.trim() || undefined,
        nit: companyNit.trim() || undefined,
        // `undefined` (no `null`) para que el transporte HTTP lo omita.
        entityType: legalEntity.entityType ?? undefined,
        bylawsRequireLegalReserve: legalEntity.bylawsRequireLegalReserve ?? undefined,
      },
      language,
    });
  };

  const restart = () => {
    reset();
    extraction.reset();
  };

  if (state.status === 'running') {
    return (
      <div className="mt-8">
        <RunProgress
          title={survival.running}
          stages={STAGES.map((key) => ({ key, label: survival.progressStages[key] }))}
          events={state.progress}
          cancelLabel={survival.cancel}
          onCancel={cancel}
        />
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="mt-8">
        <RunError
          title={survival.error}
          error={state.error}
          reasonsTitle={survival.blockedReasonsTitle}
          reasons={state.reasons}
          retryLabel={survival.runAgain}
          onRetry={restart}
        />
      </div>
    );
  }

  if (state.status === 'done') {
    const { report } = state;
    const { cards, synthesis } = survival;
    const issues = [...(report.validation?.errors ?? []), ...(report.validation?.warnings ?? [])];
    const calendar = report.fiscalAnchor?.calendarioDian;
    const alerts = report.fiscalAnchor?.alertas ?? [];
    return (
      <div className="mt-8">
        <ReportSection id="conclusiones" title={synthesis.title}>
          {report.metadata.partial && (
            <Notice role="status">
              <p>{synthesis.partial}</p>
            </Notice>
          )}
          {issues.length > 0 && (
            <Notice role="status" title={synthesis.checks}>
              <List items={issues} />
            </Notice>
          )}
          {report.synthesis.topRecommendations.length > 0 && (
            <div className="relative overflow-x-auto">
              <table className={cn('tabla sm:min-w-[34rem]', STACKED)}>
                <thead>
                  <tr>
                    <th scope="col">{synthesis.recommendation}</th>
                    <th scope="col">{synthesis.norm}</th>
                    <th scope="col" className="cifra">{synthesis.impact}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.synthesis.topRecommendations.map((r) => (
                    <tr key={r.orden}>
                      <th scope="row" className="max-sm:font-semibold!">{r.titulo}</th>
                      <td data-label={synthesis.norm} className="text-n-700">{r.norma}</td>
                      <td data-label={synthesis.impact} className="cifra">{r.impacto > 0 ? formatCOP(r.impacto) : nd(language)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Expandable label={synthesis.cta}>
            <MarkdownReport markdown={report.synthesis.markdown} />
          </Expandable>
        </ReportSection>

        <TetSection data={report.tet} t={cards.tet} language={language} />
        <RetentionSection data={report.retentionShield} t={cards.retention} language={language} />
        <CashPaymentsSection data={report.antiDian} t={cards.antiDian} language={language} />
        <ReserveSection
          data={report.contingencyReserve}
          t={cards.reserve}
          language={language}
          entityType={legalEntity.entityType}
          bylawsRequireLegalReserve={legalEntity.bylawsRequireLegalReserve}
        />
        <DividendSection data={report.dividendOptimizer} t={cards.dividend} language={language} />

        {report.fiscalAnchor && (
          <div className="space-y-8 border-t border-n-300 py-8">
            <FiscalFigures
              anchor={report.fiscalAnchor}
              language={language}
              title={t.elite.areas.escudo.figuresTitle}
            />
            {alerts.length > 0 && (
              <Notice title={t.elite.areas.escudo.alerts.title}>
                <List items={alerts.map((a) => anchorT.alertas[a.codigo] ?? a.mensaje)} />
              </Notice>
            )}
            <p className="max-w-3xl text-sm leading-body text-n-700">{anchorT.disclaimer}</p>
            {calendar && calendar.vencimientos.length > 0 && <DueDates calendar={calendar} language={language} />}
          </div>
        )}

        <div className="border-t border-n-300 pt-6">
          <Button variant="secondary" onClick={restart}>
            {survival.runAgain}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="mt-8 max-w-3xl space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        run();
      }}
    >
      <BalanceFile id="survival-balance" extraction={extraction} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="survival-company-name" label={form.name}>
          <input
            id="survival-company-name"
            type="text"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className={cn(FIELD, 'h-10')}
          />
        </Field>
        <Field id="survival-company-nit" label={form.nit}>
          <input
            id="survival-company-nit"
            type="text"
            value={companyNit}
            onChange={(e) => setCompanyNit(e.target.value)}
            className={cn(FIELD, 'h-10 tabular-nums')}
          />
        </Field>
        <Field id="survival-entity-type" label={form.entityType}>
          <select
            id="survival-entity-type"
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className={cn(FIELD, 'h-10')}
          >
            <option value="">{form.entityUnknown}</option>
            {ENTITY_TYPES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        {isSas && (
          <label
            htmlFor="survival-bylaws-legal-reserve"
            className="flex min-h-10 items-center gap-2.5 self-end text-sm text-n-1000"
          >
            <input
              id="survival-bylaws-legal-reserve"
              type="checkbox"
              checked={bylaws}
              onChange={(e) => setBylaws(e.target.checked)}
              className="h-4 w-4 accent-n-900"
            />
            {form.bylaws}
          </label>
        )}
      </div>
      <Button type="submit" disabled={!rawData.trim()}>
        {survival.run}
      </Button>
    </form>
  );
}
