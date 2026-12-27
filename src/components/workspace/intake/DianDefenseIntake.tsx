'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { StepWizard, type WizardStep } from '@/design-system/components/StepWizard';
import type { DianDefenseIntake as DianDefenseIntakeType } from '@/types/platform';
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

/** Sólo los valores que se guardan; su texto vive en `intake.dian`. */
const ACT_VALUES = [
  'requerimiento_ordinario',
  'requerimiento_especial',
  'pliego_cargos',
  'liquidacion_oficial',
  'emplazamiento',
  'otro',
] as const;

const TAX_VALUES = ['iva', 'renta', 'retencion', 'ica', 'otro'] as const;

const DEFAULT_VALUES: DianDefenseIntakeType = {
  caseType: 'dian_defense',
  actType: 'requerimiento_ordinario',
  taxes: [],
  periodStart: '',
  periodEnd: '',
  disputedAmount: undefined,
  responseDeadline: '',
  expedienteNumber: '',
  additionalContext: '',
};

export function DianDefenseIntake() {
  const startConsultation = useStartIntakeConsultation();
  const extraction = useDocumentExtraction();
  const extractionState = extraction.state;
  const { language } = useLanguage();
  const c = dict[language].intake.common;
  const t = dict[language].intake.dian;
  const [step, setStep] = useState(0);
  const [skippedUpload, setSkippedUpload] = useState(false);
  const [values, setValues] = useIntakePersistence('dian_defense', DEFAULT_VALUES);

  const updateField = useCallback(
    <K extends keyof DianDefenseIntakeType>(key: K, val: DianDefenseIntakeType[K]) => {
      setValues((prev) => ({ ...prev, [key]: val }));
    },
    [setValues],
  );

  const toggleTax = useCallback(
    (tax: DianDefenseIntakeType['taxes'][number]) => {
      setValues((prev) => ({
        ...prev,
        taxes: prev.taxes.includes(tax)
          ? prev.taxes.filter((t) => t !== tax)
          : [...prev.taxes, tax],
      }));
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

      // Detect act type from keywords
      if (text.includes('requerimiento especial')) {
        updateField('actType', 'requerimiento_especial');
      } else if (text.includes('requerimiento ordinario') || text.includes('requerimiento')) {
        updateField('actType', 'requerimiento_ordinario');
      } else if (text.includes('pliego de cargos')) {
        updateField('actType', 'pliego_cargos');
      } else if (text.includes('liquidacion oficial') || text.includes('liquidacion de revision')) {
        updateField('actType', 'liquidacion_oficial');
      } else if (text.includes('emplazamiento')) {
        updateField('actType', 'emplazamiento');
      }

      // Detect taxes involved
      const detectedTaxes: DianDefenseIntakeType['taxes'] = [];
      if (/\biva\b|impuesto.*valor.*agregado/i.test(text)) detectedTaxes.push('iva');
      if (/\brenta\b|impuesto.*renta/i.test(text)) detectedTaxes.push('renta');
      if (/\bretencion\b|retencion.*fuente/i.test(text)) detectedTaxes.push('retencion');
      if (/\bica\b|industria.*comercio/i.test(text)) detectedTaxes.push('ica');
      if (detectedTaxes.length > 0) {
        setValues((prev) => ({ ...prev, taxes: detectedTaxes }));
      }

      // Detect amounts (COP patterns)
      const amountMatch = extractionState.extracted.rawText.match(/\$[\s]*([0-9.,]+)/);
      if (amountMatch) {
        const digits = amountMatch[1].replace(/\./g, '').replace(',', '');
        const amount = parseInt(digits, 10);
        if (amount > 0) updateField('disputedAmount', amount);
      }

      // Detect expediente number
      const expedienteMatch = extractionState.extracted.rawText.match(
        /(?:expediente|radicado|auto)[:\s#]*([0-9-]{6,})/i,
      );
      if (expedienteMatch) {
        updateField('expedienteNumber', expedienteMatch[1]);
      }

      // Detect deadlines (date patterns like DD/MM/YYYY or YYYY-MM-DD)
      const dateMatch = extractionState.extracted.rawText.match(
        /(?:plazo|termino|vence|fecha\s*limite|responder\s*antes)[:\s]*(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})/i,
      );
      if (dateMatch) {
        const [, d, m, y] = dateMatch;
        updateField('responseDeadline', `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
      }

      // Auto-advance to review step
      const timer = setTimeout(() => setStep(1), 800);
      return () => clearTimeout(timer);
    }
  }, [extractionState.status, extractionState.extracted, updateField, setValues]);

  const formatCOPInput = (raw: string): number | undefined => {
    const digits = raw.replace(/\D/g, '');
    return digits ? parseInt(digits, 10) : undefined;
  };

  const displayCOP = (amount: number | undefined): string => {
    if (!amount) return '';
    return amount.toLocaleString('es-CO');
  };

  const handleSubmit = useCallback(() => {
    startConsultation('dian-defense', values, extractionState.chatDocument);
  }, [startConsultation, values, extractionState.chatDocument]);

  // Confidence tracking for extracted fields
  const extractedConfidence: Record<string, FieldConfidence> = {};
  if (extractionState.status === 'done' && extractionState.extracted) {
    const text = extractionState.extracted.rawText.toLowerCase();
    if (/requerimiento|pliego|liquidacion|emplazamiento/.test(text))
      extractedConfidence.actType = 'high';
    if (/\biva\b|\brenta\b|\bretencion\b|\bica\b/.test(text)) extractedConfidence.taxes = 'high';
    if (/\$[\s]*[0-9.,]+/.test(extractionState.extracted.rawText))
      extractedConfidence.disputedAmount = 'medium';
    if (/expediente|radicado/.test(text)) extractedConfidence.expedienteNumber = 'medium';
    if (/plazo|termino|vence|fecha\s*limite/.test(text))
      extractedConfidence.responseDeadline = 'medium';
  }
  const detected = Object.values(extractedConfidence).filter(
    (c) => c === 'high' || c === 'medium',
  ).length;
  const totalFields = 5;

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
      isValid: !!values.actType && !!values.responseDeadline && values.taxes.length > 0,
      component: (
        <div className="max-w-2xl space-y-6">
          <StepHeading title={t.detailsTitle}>{t.detailsDesc}</StepHeading>
          {!skippedUpload && <FoundNote found={detected} total={totalFields} c={c} />}

          <div>
            <span id="dian-act-label" className={LABEL}>
              {t.actStepTitle}
              <SourceNote level={extractedConfidence.actType} c={c} />
            </span>
            <ChoiceList
              labelledBy="dian-act-label"
              options={ACT_VALUES.map((value) => ({
                value,
                label: t.actTypes[value].label,
                detail: t.actTypes[value].description,
              }))}
              isActive={(value) => values.actType === value}
              onPick={(value) => updateField('actType', value)}
            />
          </div>

          <div>
            <span id="dian-taxes-label" className={LABEL}>
              {t.taxesLabel} <Hint>{c.required}</Hint>
              <SourceNote level={extractedConfidence.taxes} c={c} />
            </span>
            <Options
              labelledBy="dian-taxes-label"
              options={TAX_VALUES.map((value) => ({ value, label: t.taxOptions[value] }))}
              isActive={(value) => values.taxes.includes(value)}
              onPick={toggleTax}
            />
          </div>

          <div>
            <label htmlFor="dian-response-deadline" className={LABEL}>
              {t.deadlineLabel} <Hint>{c.required}</Hint>
              <SourceNote level={extractedConfidence.responseDeadline} c={c} />
            </label>
            <input
              id="dian-response-deadline"
              type="date"
              value={values.responseDeadline}
              onChange={(e) => updateField('responseDeadline', e.target.value)}
              className={FIELD}
            />
          </div>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label htmlFor="dian-period-start" className={LABEL}>
                {c.periodFrom}
              </label>
              <input
                id="dian-period-start"
                type="month"
                value={values.periodStart}
                onChange={(e) => updateField('periodStart', e.target.value)}
                className={FIELD}
              />
            </div>
            <div>
              <label htmlFor="dian-period-end" className={LABEL}>
                {c.periodTo}
              </label>
              <input
                id="dian-period-end"
                type="month"
                value={values.periodEnd}
                onChange={(e) => updateField('periodEnd', e.target.value)}
                className={FIELD}
              />
            </div>
          </div>
          <div>
            <label htmlFor="dian-disputed-amount" className={LABEL}>
              {t.disputedAmountLabel} <Hint>{c.optional}</Hint>
              <SourceNote level={extractedConfidence.disputedAmount} c={c} />
            </label>
            <div className="relative">
              <span
                aria-hidden="true"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-md text-n-700"
              >
                $
              </span>
              <input
                id="dian-disputed-amount"
                type="text"
                inputMode="numeric"
                value={displayCOP(values.disputedAmount)}
                onChange={(e) => updateField('disputedAmount', formatCOPInput(e.target.value))}
                className={cn(FIELD, 'pl-7 tabular-nums')}
              />
            </div>
          </div>
          <div>
            <label htmlFor="dian-expediente-number" className={LABEL}>
              {t.expedienteLabel} <Hint>{c.optional}</Hint>
              <SourceNote level={extractedConfidence.expedienteNumber} c={c} />
            </label>
            <input
              id="dian-expediente-number"
              type="text"
              value={values.expedienteNumber ?? ''}
              onChange={(e) => updateField('expedienteNumber', e.target.value)}
              placeholder={t.expedientePlaceholder}
              className={FIELD}
            />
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
      component: <IntakePreview caseType="dian_defense" data={values} />,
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
