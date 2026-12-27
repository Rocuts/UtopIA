'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { StepWizard, type WizardStep } from '@/design-system/components/StepWizard';
import type { FinancialIntelIntake as FinancialIntelIntakeType } from '@/types/platform';
import { useLanguage } from '@/context/LanguageContext';
import { dict } from '@/lib/i18n/dictionaries';
import { useIntakePersistence } from './useIntakePersistence';
import { useStartIntakeConsultation } from './useStartIntakeConsultation';
import { IntakePreview } from './IntakePreview';
import { SupportDocsNote } from './SupportDocsNote';
import { useDocumentExtraction, type FieldConfidence } from './useDocumentExtraction';
import {
  ChoiceList,
  FIELD,
  FoundNote,
  Hint,
  IntakeUploadStep,
  LABEL,
  SourceNote,
  StepHeading,
  TEXTAREA,
} from './pieces';

type AnalysisType = FinancialIntelIntakeType['analyses'][number];

/** Sólo los valores que se guardan; su texto vive en `intake.financialIntel`. */
const ANALYSIS_VALUES: AnalysisType[] = [
  'cash_flow',
  'breakeven',
  'dcf_valuation',
  'cost_structure',
  'profitability',
  'tax_simulation',
  'merger_scenario',
];

const DEFAULT_VALUES: FinancialIntelIntakeType = {
  caseType: 'financial_intel',
  analyses: [],
  period: '',
  specificQuestion: '',
};

export function FinancialIntelIntake() {
  const startConsultation = useStartIntakeConsultation();
  const extraction = useDocumentExtraction();
  const extractionState = extraction.state;
  const { language } = useLanguage();
  const c = dict[language].intake.common;
  const t = dict[language].intake.financialIntel;
  const [step, setStep] = useState(0);
  const [skippedUpload, setSkippedUpload] = useState(false);
  const [values, setValues] = useIntakePersistence('financial_intel', DEFAULT_VALUES);

  const toggleAnalysis = useCallback(
    (analysis: AnalysisType) => {
      setValues((prev) => ({
        ...prev,
        analyses: prev.analyses.includes(analysis)
          ? prev.analyses.filter((a) => a !== analysis)
          : [...prev.analyses, analysis],
      }));
    },
    [setValues],
  );

  const updateField = useCallback(
    <K extends keyof FinancialIntelIntakeType>(key: K, val: FinancialIntelIntakeType[K]) => {
      setValues((prev) => ({ ...prev, [key]: val }));
    },
    [setValues],
  );

  // Pre-fill from extraction — guarded by a ref so debounced re-renders
  // (e.g. autosave from useIntakePersistence) can't re-trigger prefill and
  // yank the user back to step 0 mid-edit.
  const hasAutoAdvancedRef = useRef(false);
  useEffect(() => {
    if (extractionState.status === 'idle') {
      hasAutoAdvancedRef.current = false;
      return;
    }
    if (
      extractionState.status === 'done' &&
      extractionState.extracted &&
      !hasAutoAdvancedRef.current
    ) {
      hasAutoAdvancedRef.current = true;
      const text = extractionState.extracted.rawText.toLowerCase();

      // Detect period
      const periodMatch = extractionState.extracted.rawText.match(
        /(?:periodo|ano|vigencia|corte)[:\s]*(\d{4})[-/]?(\d{1,2})?/i,
      );
      if (periodMatch) {
        const year = periodMatch[1];
        const month = periodMatch[2] ? periodMatch[2].padStart(2, '0') : '12';
        updateField('period', `${year}-${month}`);
      }

      // Auto-suggest analyses based on document content
      const suggestedAnalyses: AnalysisType[] = [];
      if (/flujo.*efectivo|flujo.*caja|cash\s*flow/i.test(text))
        suggestedAnalyses.push('cash_flow');
      if (/punto.*equilibrio|break\s*even/i.test(text)) suggestedAnalyses.push('breakeven');
      if (/ebitda|margen|rentabilidad|roe|roa/i.test(text)) suggestedAnalyses.push('profitability');
      if (/costos?\s*fijos?|costos?\s*variables?|estructura.*costos?/i.test(text))
        suggestedAnalyses.push('cost_structure');
      if (/impuesto|tributari|fiscal|renta/i.test(text)) suggestedAnalyses.push('tax_simulation');
      if (/valoracion|dcf|wacc|descont/i.test(text)) suggestedAnalyses.push('dcf_valuation');
      if (/fusion|adquisicion|merger|integracion/i.test(text))
        suggestedAnalyses.push('merger_scenario');

      // If we detected relevant analyses, pre-select them; otherwise default to profitability
      if (suggestedAnalyses.length > 0) {
        setValues((prev) => ({ ...prev, analyses: suggestedAnalyses }));
      } else if (
        extractionState.extracted.isTrialBalance ||
        /balance|estado.*financiero|activo.*pasivo/i.test(text)
      ) {
        setValues((prev) => ({ ...prev, analyses: ['profitability', 'cost_structure'] }));
      }

      // Auto-advance to review step
      const timer = setTimeout(() => setStep(1), 800);
      return () => clearTimeout(timer);
    }
  }, [extractionState.status, extractionState.extracted, updateField, setValues]);

  const handleSubmit = useCallback(() => {
    startConsultation('financial-intelligence', values, extractionState.chatDocument);
  }, [startConsultation, values, extractionState.chatDocument]);

  // Confidence tracking
  const extractedConfidence: Record<string, FieldConfidence> = {};
  if (extractionState.status === 'done' && extractionState.extracted) {
    const text = extractionState.extracted.rawText.toLowerCase();
    if (/periodo|ano|vigencia|corte/i.test(text)) extractedConfidence.period = 'medium';
    if (values.analyses.length > 0 && !skippedUpload) extractedConfidence.analyses = 'medium';
  }
  const detected = Object.values(extractedConfidence).filter(
    (c) => c === 'high' || c === 'medium',
  ).length;
  const totalFields = 2;

  const steps: WizardStep[] = [
    {
      id: 'upload',
      label: c.stepDocument,
      isValid: extractionState.status === 'done' || skippedUpload,
      component: (
        <IntakeUploadStep
          extraction={extraction}
          subtitle={t.uploadSubtitle}
          sublabel={`${t.dropzoneSublabel}. ${c.fileTypesHint}`}
          found={detected}
          total={totalFields}
          c={c}
          onSkip={() => {
            setSkippedUpload(true);
            setStep(1);
          }}
        />
      ),
    },
    {
      id: 'details',
      label: c.stepDetails,
      isValid: values.analyses.length >= 1 && !!values.period,
      component: (
        <div className="max-w-2xl space-y-6">
          <StepHeading title={t.detailsTitle}>{t.detailsDesc}</StepHeading>
          {!skippedUpload && <FoundNote found={detected} total={totalFields} c={c} />}

          <div>
            <span id="fin-analyses-label" className={LABEL}>
              {t.analysesStepTitle} <Hint>{c.required}</Hint>
              <SourceNote level={extractedConfidence.analyses} c={c} />
            </span>
            <p className="mb-3 text-sm text-n-700">{t.analysesStepDesc}</p>
            <ChoiceList
              multiple
              labelledBy="fin-analyses-label"
              options={ANALYSIS_VALUES.map((value) => ({
                value,
                label: t.analyses[value].label,
                detail: t.analyses[value].description,
              }))}
              isActive={(value) => values.analyses.includes(value)}
              onPick={toggleAnalysis}
            />
            {/* El plural va como cadena completa: en inglés cambia la raíz. */}
            <p aria-live="polite" className="mt-2 text-sm text-n-700">
              {values.analyses.length > 0 &&
                (values.analyses.length === 1 ? t.selectedOne : t.selectedMany).replace(
                  '{n}',
                  String(values.analyses.length),
                )}
            </p>
          </div>

          <div>
            <label htmlFor="fin-period" className={LABEL}>
              {t.periodLabel} <Hint>{c.required}</Hint>
              <SourceNote level={extractedConfidence.period} c={c} />
            </label>
            <input
              id="fin-period"
              type="month"
              value={values.period}
              onChange={(e) => updateField('period', e.target.value)}
              className={FIELD}
            />
          </div>

          <div>
            <label htmlFor="fin-specific-question" className={LABEL}>
              {t.questionLabel} <Hint>{t.questionOptional}</Hint>
            </label>
            <textarea
              id="fin-specific-question"
              value={values.specificQuestion ?? ''}
              onChange={(e) => {
                if (e.target.value.length <= 500) {
                  updateField('specificQuestion', e.target.value);
                }
              }}
              placeholder={t.questionPlaceholder}
              rows={3}
              className={TEXTAREA}
            />
            <p className="mt-1 text-right text-xs tabular-nums text-n-700">
              {(values.specificQuestion ?? '').length}/500
            </p>
          </div>

          <SupportDocsNote title={c.supportDocsTitle} documents={t.docsLabel}>
            {c.supportDocsInChat}
          </SupportDocsNote>
        </div>
      ),
    },
    {
      id: 'preview',
      label: c.stepPreview,
      isValid: true,
      component: <IntakePreview caseType="financial_intel" data={values} />,
    },
  ];

  return (
    <StepWizard
      steps={steps}
      currentStep={step}
      onNext={() => setStep((s) => Math.min(s + 1, steps.length - 1))}
      onBack={() => setStep((s) => Math.max(s - 1, 0))}
      onSubmit={handleSubmit}
      submitLabel={t.submitLabel}
      className="h-full"
    />
  );
}
