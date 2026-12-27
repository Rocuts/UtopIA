'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { StepWizard, type WizardStep } from '@/design-system/components/StepWizard';
import type { TaxRefundIntake as TaxRefundIntakeType } from '@/types/platform';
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
  Options,
  SourceNote,
  StepHeading,
} from './pieces';

/** Sólo los valores que se guardan; su texto y su norma viven en `intake.refund`. */
const TAX_VALUES = ['iva', 'renta', 'retencion'] as const;

const DEFAULT_VALUES: TaxRefundIntakeType = {
  caseType: 'tax_refund',
  taxType: 'iva',
  period: '',
  approximateAmount: undefined,
  alreadyFiled: false,
  filingNumber: '',
};

export function TaxRefundIntake() {
  const startConsultation = useStartIntakeConsultation();
  const extraction = useDocumentExtraction();
  const extractionState = extraction.state;
  const { language } = useLanguage();
  const c = dict[language].intake.common;
  const t = dict[language].intake.refund;
  const [step, setStep] = useState(0);
  const [skippedUpload, setSkippedUpload] = useState(false);
  const [values, setValues] = useIntakePersistence('tax_refund', DEFAULT_VALUES);

  const updateField = useCallback(
    <K extends keyof TaxRefundIntakeType>(key: K, val: TaxRefundIntakeType[K]) => {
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

      // Detect tax type
      if (/\biva\b|impuesto.*valor.*agregado|saldo.*favor.*iva/i.test(text)) {
        updateField('taxType', 'iva');
      } else if (/\brenta\b|impuesto.*renta|saldo.*favor.*renta/i.test(text)) {
        updateField('taxType', 'renta');
      } else if (/\bretencion\b|retencion.*fuente/i.test(text)) {
        updateField('taxType', 'retencion');
      }

      // Detect period (year-month or just year)
      const periodMatch = extractionState.extracted.rawText.match(
        /(?:periodo|periodo\s*gravable|vigencia|bimestre|ano\s*gravable)[:\s]*(\d{4})[-/]?(\d{1,2})?/i,
      );
      if (periodMatch) {
        const year = periodMatch[1];
        const month = periodMatch[2] ? periodMatch[2].padStart(2, '0') : '01';
        updateField('period', `${year}-${month}`);
      }

      // Detect amount
      const amountMatch = extractionState.extracted.rawText.match(
        /(?:saldo\s*a?\s*favor|total\s*a?\s*devolver|valor)[:\s]*\$?[\s]*([0-9.,]+)/i,
      );
      if (amountMatch) {
        const digits = amountMatch[1].replace(/\./g, '').replace(',', '');
        const amount = parseInt(digits, 10);
        if (amount > 0) updateField('approximateAmount', amount);
      }

      // Detect filing number
      const filingMatch = extractionState.extracted.rawText.match(
        /(?:radicado|numero\s*de\s*radicado|formulario)[:\s#]*(\d{8,})/i,
      );
      if (filingMatch) {
        updateField('alreadyFiled', true);
        updateField('filingNumber', filingMatch[1]);
      }

      // Auto-advance to review step
      const timer = setTimeout(() => setStep(1), 800);
      return () => clearTimeout(timer);
    }
  }, [extractionState.status, extractionState.extracted, updateField]);

  const formatCOPInput = (raw: string): number | undefined => {
    const digits = raw.replace(/\D/g, '');
    return digits ? parseInt(digits, 10) : undefined;
  };

  const displayCOP = (amount: number | undefined): string => {
    if (!amount) return '';
    return amount.toLocaleString('es-CO');
  };

  const handleSubmit = useCallback(() => {
    startConsultation('tax-refund', values, extractionState.chatDocument);
  }, [startConsultation, values, extractionState.chatDocument]);

  // Confidence tracking
  const extractedConfidence: Record<string, FieldConfidence> = {};
  if (extractionState.status === 'done' && extractionState.extracted) {
    const text = extractionState.extracted.rawText.toLowerCase();
    if (/\biva\b|\brenta\b|\bretencion\b/.test(text)) extractedConfidence.taxType = 'high';
    if (/periodo|vigencia|ano\s*gravable/i.test(text)) extractedConfidence.period = 'medium';
    if (/saldo.*favor|total.*devolver|valor/i.test(text))
      extractedConfidence.approximateAmount = 'medium';
    if (/radicado|formulario/i.test(text)) extractedConfidence.filingNumber = 'medium';
  }
  const detected = Object.values(extractedConfidence).filter(
    (c) => c === 'high' || c === 'medium',
  ).length;
  const totalFields = 4;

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
      isValid: !!values.taxType && !!values.period,
      component: (
        <div className="max-w-2xl space-y-6">
          <StepHeading title={t.detailsTitle}>{t.detailsDesc}</StepHeading>
          {!skippedUpload && <FoundNote found={detected} total={totalFields} c={c} />}

          <div>
            <span id="refund-type-label" className={LABEL}>
              {t.typeStepTitle}
              <SourceNote level={extractedConfidence.taxType} c={c} />
            </span>
            <ChoiceList
              labelledBy="refund-type-label"
              options={TAX_VALUES.map((value) => ({
                value,
                label: t.taxTypes[value].label,
                detail: (
                  <>
                    {t.taxTypes[value].description}
                    <span className="mt-0.5 block text-xs">{t.taxTypes[value].reference}</span>
                  </>
                ),
              }))}
              isActive={(value) => values.taxType === value}
              onPick={(value) => updateField('taxType', value)}
            />
          </div>

          <div>
            <label htmlFor="refund-period" className={LABEL}>
              {t.periodLabel} <Hint>{c.required}</Hint>
              <SourceNote level={extractedConfidence.period} c={c} />
            </label>
            <input
              id="refund-period"
              type="month"
              value={values.period}
              onChange={(e) => updateField('period', e.target.value)}
              className={FIELD}
            />
          </div>
          <div>
            <label htmlFor="refund-approximate-amount" className={LABEL}>
              {t.amountLabel} <Hint>{c.optional}</Hint>
              <SourceNote level={extractedConfidence.approximateAmount} c={c} />
            </label>
            <div className="relative">
              <span
                aria-hidden="true"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-md text-n-700"
              >
                $
              </span>
              <input
                id="refund-approximate-amount"
                type="text"
                inputMode="numeric"
                value={displayCOP(values.approximateAmount)}
                onChange={(e) => updateField('approximateAmount', formatCOPInput(e.target.value))}
                className={cn(FIELD, 'pl-7 tabular-nums')}
              />
            </div>
          </div>

          <div>
            <span id="refund-already-filed-label" className={LABEL}>
              {t.alreadyFiledLabel}
            </span>
            <Options
              labelledBy="refund-already-filed-label"
              options={[
                { value: true, label: t.filedYes },
                { value: false, label: t.filedNo },
              ]}
              isActive={(value) => values.alreadyFiled === value}
              onPick={(value) => updateField('alreadyFiled', value)}
            />
          </div>

          {values.alreadyFiled && (
            <div>
              <label htmlFor="refund-filing-number" className={LABEL}>
                {t.filingNumberLabel}
                <SourceNote level={extractedConfidence.filingNumber} c={c} />
              </label>
              <input
                id="refund-filing-number"
                type="text"
                value={values.filingNumber ?? ''}
                onChange={(e) => updateField('filingNumber', e.target.value)}
                placeholder={t.filingNumberPlaceholder}
                className={FIELD}
              />
            </div>
          )}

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
      component: <IntakePreview caseType="tax_refund" data={values} />,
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
