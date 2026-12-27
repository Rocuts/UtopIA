'use client';

import { useState, useEffect } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { dict } from '@/lib/i18n/dictionaries';
import { StepWizard, type WizardStep } from '@/design-system/components/StepWizard';
import type { CompanyMetadata } from '@/types/platform';
import { UNIDADES_MONETARIAS, type UnidadMonetaria } from '@/lib/upload/ingest-directives';
import type { GenericChatCaseType, GenericChatIntake } from './intakeMessage';
import { buildIntakePipeline } from './intakePipeline';
import { useStartIntakeConsultation } from './useStartIntakeConsultation';
import { useDocumentExtraction } from './useDocumentExtraction';
import {
  Facts,
  FIELD,
  FoundNote,
  Hint,
  IntakeUploadStep,
  LABEL,
  Options,
  SourceNote,
  StepHeading,
  TEXTAREA,
} from './pieces';

interface GenericPipelineIntakeProps {
  caseType: GenericChatCaseType;
  useCase: string;
  subtitle: string;
}

/** Último año cerrado: el que normalmente se trabaja. */
const DEFAULT_PERIOD = String(new Date().getFullYear() - 1);

/** 'otro' es la única forma societaria cuyo nombre se traduce. */
const ENTITY_VALUES = ['SAS', 'SA', 'LTDA', 'SCS', 'otro'] as const;

function formatNit(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

export function GenericPipelineIntake({ caseType, useCase, subtitle }: GenericPipelineIntakeProps) {
  const startConsultation = useStartIntakeConsultation();
  const documentExtraction = useDocumentExtraction();
  const extractionState = documentExtraction.state;
  const { language } = useLanguage();
  const c = dict[language].intake.common;
  const t = dict[language].intake.generic;
  const [currentStep, setCurrentStep] = useState(0);
  const [skippedUpload, setSkippedUpload] = useState(false);
  const [company, setCompany] = useState({
    name: '',
    nit: '',
    entityType: 'SAS',
    sector: '',
    city: '',
    legalRepresentative: '',
    accountant: '',
  });
  const [period, setPeriod] = useState(DEFAULT_PERIOD);
  const [instructions, setInstructions] = useState('');
  const [unidad, setUnidad] = useState<UnidadMonetaria | null>(null);

  // Prefill una sola vez por extracción, en el render en que llega (la
  // identidad del resultado la distingue de los re-renders posteriores, así que
  // una edición del usuario nunca se pisa). Sin extracción vigente vuelve a null.
  const extraction = extractionState.status === 'done' ? extractionState.extracted : null;
  const [prefilledFrom, setPrefilledFrom] = useState<typeof extraction>(null);
  if (extraction !== prefilledFrom) {
    setPrefilledFrom(extraction);
    setUnidad(null);
    if (extraction) {
      const { company: found, fiscalPeriod } = extraction;
      setCompany((prev) => ({
        ...prev,
        name: found.name || prev.name,
        nit: found.nit || prev.nit,
        entityType: found.entityType || prev.entityType,
        city: found.city || prev.city,
        legalRepresentative: found.legalRepresentative || prev.legalRepresentative,
        accountant: found.accountant || prev.accountant,
        sector: found.sector || prev.sector,
      }));
      if (fiscalPeriod) setPeriod(fiscalPeriod);
    }
  }

  // Auto-avance al paso de revisión, con una pausa para leer el resultado.
  useEffect(() => {
    if (!prefilledFrom) return;
    const timer = setTimeout(() => setCurrentStep(1), 800);
    return () => clearTimeout(timer);
  }, [prefilledFrom]);

  const unitDeclared = extraction?.unit?.declared ?? null;
  const intake: GenericChatIntake = {
    caseType,
    company: { ...company, entityType: company.entityType as CompanyMetadata['entityType'] },
    period,
    specialInstructions: instructions,
  };
  // Con datos suficientes se genera el informe especializado; si no, el caso
  // abre una consulta de chat. La vista previa dice cuál de los dos ocurrirá.
  const pipeline = buildIntakePipeline(
    intake,
    { rawText: extraction?.rawText ?? null, unidad: unitDeclared ? unidad : null },
    language,
  );

  const handleSubmit = () => {
    startConsultation(useCase, intake, extractionState.chatDocument, pipeline);
  };

  const confidence = extractionState.extracted?.confidence ?? {};
  const detected = Object.values(confidence).filter((c) => c === 'high' || c === 'medium').length;
  const totalFields = 7;

  const steps: WizardStep[] = [
    {
      id: 'upload',
      label: c.stepDocument,
      isValid: extractionState.status === 'done' || skippedUpload,
      component: (
        <IntakeUploadStep
          extraction={documentExtraction}
          subtitle={t.uploadSubtitle}
          sublabel={`${t.dropzoneSublabel}. ${c.fileTypesHint}`}
          found={detected}
          total={totalFields}
          c={c}
          onSkip={() => {
            setSkippedUpload(true);
            setCurrentStep(1);
          }}
        />
      ),
    },
    {
      id: 'review',
      label: t.stepData,
      isValid:
        company.name.trim().length > 0 &&
        company.nit.length > 5 &&
        period.trim().length > 0 &&
        (!unitDeclared || unidad !== null),
      component: (
        <div className="max-w-2xl space-y-6">
          <StepHeading title={t.reviewTitle} />
          <FoundNote found={detected} total={totalFields} c={c} />

          {unitDeclared && (
            <div className="bg-notice px-4 py-3">
              <p id="generic-unit-label" className="mb-3 text-md text-n-1000">
                {unitDeclared === 'miles' ? t.unitAskMiles : t.unitAskMillones}
              </p>
              <Options
                labelledBy="generic-unit-label"
                options={UNIDADES_MONETARIAS.map((value) => ({ value, label: t.units[value] }))}
                isActive={(value) => unidad === value}
                onPick={setUnidad}
              />
            </div>
          )}

          <div>
            <label htmlFor="generic-name" className={LABEL}>
              {c.companyName} <Hint>{c.required}</Hint>
              <SourceNote level={confidence.name} c={c} />
            </label>
            <input
              id="generic-name"
              type="text"
              value={company.name}
              onChange={(e) => setCompany((prev) => ({ ...prev, name: e.target.value }))}
              aria-invalid={!company.name && !skippedUpload && extractionState.status === 'done'}
              placeholder={t.companyPlaceholder}
              className={FIELD}
            />
          </div>
          <div>
            <label htmlFor="generic-nit" className={LABEL}>
              {c.nit} <Hint>{c.required}</Hint>
              <SourceNote level={confidence.nit} c={c} />
            </label>
            <input
              id="generic-nit"
              type="text"
              value={company.nit}
              onChange={(e) => setCompany((prev) => ({ ...prev, nit: formatNit(e.target.value) }))}
              aria-invalid={!company.nit && !skippedUpload && extractionState.status === 'done'}
              inputMode="numeric"
              placeholder={c.nitPlaceholder}
              className={FIELD}
            />
          </div>

          <div>
            <span id="generic-entity-type-label" className={LABEL}>
              {t.entityTypeLabel}
              <SourceNote level={confidence.entityType} c={c} />
            </span>
            <Options
              labelledBy="generic-entity-type-label"
              options={ENTITY_VALUES.map((value) => ({
                value,
                label: value === 'otro' ? c.other : value,
              }))}
              isActive={(value) => company.entityType === value}
              onPick={(value) => setCompany((prev) => ({ ...prev, entityType: value }))}
            />
          </div>

          <div>
            <label htmlFor="generic-period" className={LABEL}>
              {t.fiscalPeriodLabel} <Hint>{c.required}</Hint>
              <SourceNote level={confidence.fiscalPeriod} c={c} />
            </label>
            <input
              id="generic-period"
              type="text"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              placeholder={DEFAULT_PERIOD}
              className={FIELD}
            />
          </div>
          <div>
            <label htmlFor="generic-city" className={LABEL}>
              {c.city}
              <SourceNote level={confidence.city} c={c} />
            </label>
            <input
              id="generic-city"
              type="text"
              value={company.city}
              onChange={(e) => setCompany((prev) => ({ ...prev, city: e.target.value }))}
              placeholder={t.cityPlaceholder}
              className={FIELD}
            />
          </div>
          <div>
            <label htmlFor="generic-sector" className={LABEL}>
              {c.sector}
            </label>
            <input
              id="generic-sector"
              type="text"
              value={company.sector}
              onChange={(e) => setCompany((prev) => ({ ...prev, sector: e.target.value }))}
              placeholder={t.sectorPlaceholder}
              className={FIELD}
            />
          </div>

          <div>
            <label htmlFor="generic-instructions" className={LABEL}>
              {t.instructionsLabel} <Hint>{c.optional}</Hint>
            </label>
            <textarea
              id="generic-instructions"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              maxLength={1000}
              rows={3}
              placeholder={t.instructionsPlaceholder}
              className={TEXTAREA}
            />
          </div>
        </div>
      ),
    },
    {
      id: 'preview',
      label: t.stepConfirm,
      isValid: true,
      component: (
        <div className="max-w-2xl space-y-6">
          <StepHeading title={c.stepPreview}>{subtitle}</StepHeading>
          <p role="status" className="text-md leading-body text-n-1000">
            {pipeline
              ? t.modeReport
              : t.modeChat[
                  caseType === 'fiscal_audit_opinion'
                    ? 'opinion'
                    : caseType === 'feasibility_study'
                      ? 'project'
                      : 'document'
                ]}
          </p>
          <Facts
            missing={c.notProvided}
            rows={[
              [c.companyName, company.name],
              [c.nit, company.nit],
              [t.entityTypeLabel, company.entityType === 'otro' ? c.other : company.entityType],
              [t.fiscalPeriodLabel, period],
              [c.city, company.city],
              [c.sector, company.sector],
              [t.instructionsLabel, instructions],
            ]}
          />
          <p className="text-sm leading-body text-n-700">{t.piiNotice}</p>
        </div>
      ),
    },
  ];

  return (
    <StepWizard
      steps={steps}
      currentStep={currentStep}
      onNext={() => setCurrentStep((s) => Math.min(s + 1, steps.length - 1))}
      onBack={() => setCurrentStep((s) => Math.max(s - 1, 0))}
      onSubmit={handleSubmit}
      submitLabel={pipeline ? t.submitReport : t.submitLabel}
    />
  );
}
