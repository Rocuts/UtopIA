'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { StepWizard, type WizardStep } from '@/design-system/components/StepWizard';
import type { DueDiligenceIntake as DueDiligenceIntakeType } from '@/types/platform';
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

/** Sólo los valores que se guardan; su texto vive en `intake.dueDiligence`. */
const PURPOSES = ['credito', 'inversion', 'venta', 'fusion', 'otro'] as const;

// 'SAS' | 'SA' | 'LTDA' | 'SCS' son formas societarias colombianas: son el
// valor y a la vez su propia etiqueta. Sólo 'otro' necesita traducción.
const ENTITY_VALUES: DueDiligenceIntakeType['entityType'][] = ['SAS', 'SA', 'LTDA', 'SCS', 'otro'];

const NIIF_GROUPS = [
  { value: 1 as const, key: 'g1' as const },
  { value: 2 as const, key: 'g2' as const },
  { value: 3 as const, key: 'g3' as const },
];

const DEFAULT_VALUES: DueDiligenceIntakeType = {
  caseType: 'due_diligence',
  purpose: 'credito',
  companyName: '',
  nit: '',
  periodStart: '',
  periodEnd: '',
  entityType: 'SAS',
  niifGroup: 2,
};

function formatNIT(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 10)}`;
}

export function DueDiligenceIntake() {
  const startConsultation = useStartIntakeConsultation();
  const extraction = useDocumentExtraction();
  const extractionState = extraction.state;
  const { language } = useLanguage();
  const c = dict[language].intake.common;
  const t = dict[language].intake.dueDiligence;
  const [step, setStep] = useState(0);
  const [skippedUpload, setSkippedUpload] = useState(false);
  const [values, setValues] = useIntakePersistence('due_diligence', DEFAULT_VALUES);

  const updateField = useCallback(
    <K extends keyof DueDiligenceIntakeType>(key: K, val: DueDiligenceIntakeType[K]) => {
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
      const ext = extractionState.extracted;

      // Company name
      if (ext.company.name) updateField('companyName', ext.company.name);

      // NIT
      if (ext.company.nit) updateField('nit', ext.company.nit);

      // Entity type
      if (ext.company.entityType) {
        const et = ext.company.entityType.toUpperCase();
        if (et === 'SAS' || et === 'SA' || et === 'LTDA' || et === 'SCS') {
          updateField('entityType', et as DueDiligenceIntakeType['entityType']);
        }
      }

      // NIIF group
      if (ext.niifGroup) updateField('niifGroup', ext.niifGroup);

      // Auto-advance to review step
      const timer = setTimeout(() => setStep(1), 800);
      return () => clearTimeout(timer);
    }
  }, [extractionState.status, extractionState.extracted, updateField]);

  const handleSubmit = useCallback(() => {
    startConsultation('due-diligence', values, extractionState.chatDocument);
  }, [startConsultation, values, extractionState.chatDocument]);

  // Confidence tracking
  const confidence = extractionState.extracted?.confidence ?? {};
  const extractedConfidence: Record<string, FieldConfidence> = {};
  if (extractionState.status === 'done' && extractionState.extracted) {
    if (confidence.name) extractedConfidence.companyName = confidence.name;
    if (confidence.nit) extractedConfidence.nit = confidence.nit;
    if (confidence.entityType) extractedConfidence.entityType = confidence.entityType;
    if (confidence.niifGroup && confidence.niifGroup !== 'none')
      extractedConfidence.niifGroup = confidence.niifGroup;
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
      id: 'company',
      label: c.stepDetails,
      isValid:
        !!values.purpose &&
        !!values.companyName &&
        !!values.nit &&
        !!values.periodStart &&
        !!values.periodEnd,
      component: (
        <div className="max-w-2xl space-y-6">
          <StepHeading title={t.companyStepTitle}>{t.companyStepDesc}</StepHeading>
          {!skippedUpload && <FoundNote found={detected} total={totalFields} c={c} />}

          <div>
            <span id="dd-purpose-label" className={LABEL}>
              {t.purposeStepTitle}
            </span>
            <ChoiceList
              labelledBy="dd-purpose-label"
              options={PURPOSES.map((value) => ({
                value,
                label: t.purposes[value].label,
                detail: t.purposes[value].description,
              }))}
              isActive={(value) => values.purpose === value}
              onPick={(value) => updateField('purpose', value)}
            />
          </div>

          <div>
            <label htmlFor="dd-company-name" className={LABEL}>
              {c.companyName} <Hint>{c.required}</Hint>
              <SourceNote level={extractedConfidence.companyName} c={c} />
            </label>
            <input
              id="dd-company-name"
              type="text"
              value={values.companyName}
              onChange={(e) => updateField('companyName', e.target.value)}
              placeholder={t.companyPlaceholder}
              className={FIELD}
            />
          </div>
          <div>
            <label htmlFor="dd-nit" className={LABEL}>
              {c.nit} <Hint>{c.required}</Hint>
              <SourceNote level={extractedConfidence.nit} c={c} />
            </label>
            <input
              id="dd-nit"
              type="text"
              value={values.nit}
              onChange={(e) => updateField('nit', formatNIT(e.target.value))}
              placeholder={c.nitPlaceholder}
              inputMode="numeric"
              maxLength={13}
              className={FIELD}
            />
          </div>

          <div>
            <span id="dd-entity-type-label" className={LABEL}>
              {c.entityType}
              <SourceNote level={extractedConfidence.entityType} c={c} />
            </span>
            <Options
              labelledBy="dd-entity-type-label"
              options={ENTITY_VALUES.map((value) => ({
                value,
                label: value === 'otro' ? c.other : value,
              }))}
              isActive={(value) => values.entityType === value}
              onPick={(value) => updateField('entityType', value)}
            />
          </div>

          <div>
            <span id="dd-niif-group-label" className={LABEL}>
              {c.niifGroup}
              <SourceNote level={extractedConfidence.niifGroup} c={c} />
            </span>
            <ChoiceList
              labelledBy="dd-niif-group-label"
              options={NIIF_GROUPS.map(({ value, key }) => ({
                value,
                label: t.niifGroups[key].label,
                detail: t.niifGroups[key].description,
              }))}
              isActive={(value) => values.niifGroup === value}
              onPick={(value) => updateField('niifGroup', value)}
            />
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label htmlFor="dd-period-start" className={LABEL}>
                {c.periodFrom} <Hint>{c.required}</Hint>
              </label>
              <input
                id="dd-period-start"
                type="month"
                value={values.periodStart}
                onChange={(e) => updateField('periodStart', e.target.value)}
                className={FIELD}
              />
            </div>
            <div>
              <label htmlFor="dd-period-end" className={LABEL}>
                {c.periodTo} <Hint>{c.required}</Hint>
              </label>
              <input
                id="dd-period-end"
                type="month"
                value={values.periodEnd}
                onChange={(e) => updateField('periodEnd', e.target.value)}
                className={FIELD}
              />
            </div>
          </div>

          <SupportDocsNote title={c.supportDocsTitle} documents={t.docsLabel}>
            {c.supportDocsInChat}
          </SupportDocsNote>
          <div>
            <h4 className="text-md font-semibold text-n-1000">{t.checklistTitle}</h4>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-n-700">
              {t.checklist.map((doc) => (
                <li key={doc}>{doc}</li>
              ))}
            </ul>
          </div>
        </div>
      ),
    },
    {
      id: 'preview',
      label: c.stepPreview,
      isValid: true,
      component: <IntakePreview caseType="due_diligence" data={values} />,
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
