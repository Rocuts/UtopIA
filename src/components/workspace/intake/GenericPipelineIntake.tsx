'use client';

import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Building2, ChevronRight, Upload, CheckCircle, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';
import { dict } from '@/lib/i18n/dictionaries';
import { StepWizard } from '@/design-system/components/StepWizard';
import { FileUploadZone } from '@/design-system/components/FileUploadZone';
import type { WizardStep } from '@/design-system/components/StepWizard';
import type { CompanyMetadata } from '@/types/platform';
import { UNIDADES_MONETARIAS, type UnidadMonetaria } from '@/lib/upload/ingest-directives';
import type { GenericChatCaseType, GenericChatIntake } from './intakeMessage';
import { buildIntakePipeline } from './intakePipeline';
import { useStartIntakeConsultation } from './useStartIntakeConsultation';
import { useDocumentExtraction, type FieldConfidence } from './useDocumentExtraction';

interface GenericPipelineIntakeProps {
  caseType: GenericChatCaseType;
  useCase: string;
  title: string;
  subtitle: string;
  agents: string[];
}

function formatNit(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

type IntakeCommon = (typeof dict)['es']['intake']['common'];

function ConfidenceDot({ level, c }: { level?: FieldConfidence; c: IntakeCommon }) {
  if (!level || level === 'none') return null;
  return (
    <span
      className={cn('inline-block w-1.5 h-1.5 rounded-full ml-1', level === 'high' ? 'bg-success' : 'bg-warning')}
      title={level === 'high' ? c.confHigh : c.confMedium}
    />
  );
}

export function GenericPipelineIntake({ caseType, useCase, title, subtitle, agents }: GenericPipelineIntakeProps) {
  const startConsultation = useStartIntakeConsultation();
  const { state: extractionState, uploadAndExtract, reset: resetExtraction } = useDocumentExtraction();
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
  const [period, setPeriod] = useState('2025');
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
  const detected = Object.values(confidence).filter(c => c === 'high' || c === 'medium').length;
  const totalFields = 7;

  const steps: WizardStep[] = [
    // Step 1: Upload Document
    {
      id: 'upload',
      label: c.stepDocument,
      isValid: extractionState.status === 'done' || skippedUpload,
      component: (
        <div className="space-y-4 pb-6">
          <div>
            <h3 className="text-base font-semibold text-n-900 mb-1">{c.uploadTitle}</h3>
            <p className="text-xs text-n-600">{t.uploadSubtitle}</p>
          </div>

          {extractionState.status === 'done' && extractionState.extracted ? (
            <div className="space-y-3">
              {/* Success card */}
              <div className="border border-success/30 bg-success/10 rounded-xl p-4">
                <div className="flex items-center gap-2 mb-2">
                  <CheckCircle className="w-4 h-4 text-success" />
                  <span className="text-sm font-semibold text-success">{extractionState.fileName}</span>
                </div>
                <p className="text-xs text-n-700">
                  {c.fieldsDetected.replace('{n}', String(detected)).replace('{total}', String(totalFields))}
                </p>
                {extractionState.extracted.isTrialBalance && (
                  <div className="mt-2 pt-2 border-t border-success/20 text-xs text-n-700 space-y-0.5">
                    {extractionState.extracted.accountsDetected && (
                      <p>
                        {c.accountsDetected} {extractionState.extracted.accountsDetected}
                      </p>
                    )}
                    {extractionState.extracted.equationValid !== undefined && (
                      <p>
                        {c.equationLabel}{' '}
                        {extractionState.extracted.equationValid ? c.equationValid : c.equationInvalid}
                      </p>
                    )}
                  </div>
                )}
              </div>
              <button type="button" onClick={() => { resetExtraction(); }} className="text-xs text-n-700 hover:text-n-1000 transition-colors">
                {c.uploadAnother}
              </button>
            </div>
          ) : extractionState.status === 'uploading' || extractionState.status === 'extracting' ? (
            <div role="status" className="border border-gold-500/30 bg-gold-500/10 rounded-xl p-6 text-center">
              <motion.div animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}>
                <Upload className="w-6 h-6 text-gold-500 mx-auto" />
              </motion.div>
              <p className="text-sm text-gold-700 mt-2 font-medium">
                {extractionState.status === 'uploading' ? c.uploading : c.extracting}
              </p>
              <div className="w-48 h-1.5 bg-gold-500/20 rounded-full overflow-hidden mx-auto mt-3">
                <motion.div className="h-full bg-gold-500 rounded-full" animate={{ width: `${extractionState.progress}%` }} />
              </div>
            </div>
          ) : extractionState.status === 'error' ? (
            <div role="alert" className="border border-danger/30 bg-danger/10 rounded-xl p-4">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-danger" />
                <span className="text-sm text-danger">{extractionState.error}</span>
              </div>
              <button type="button" onClick={resetExtraction} className="text-xs text-danger hover:underline mt-2">{c.retry}</button>
            </div>
          ) : (
            <FileUploadZone
              accept=".csv,.xlsx,.xls,.pdf,.docx,.doc,.jpg,.jpeg,.png"
              onUpload={uploadAndExtract}
              maxSizeMB={100}
              label={c.dropzoneLabel}
              sublabel={t.dropzoneSublabel}
            />
          )}

          {extractionState.status === 'idle' && (
            <button
              type="button"
              onClick={() => { setSkippedUpload(true); setCurrentStep(1); }}
              className="text-xs text-n-700 hover:text-n-1000 transition-colors block mx-auto"
            >
              {c.manualFill}
            </button>
          )}
        </div>
      ),
    },

    // Step 2: Review + Complete Data
    {
      id: 'review',
      label: t.stepData,
      isValid:
        company.name.trim().length > 0 &&
        company.nit.length > 5 &&
        period.trim().length > 0 &&
        (!unitDeclared || unidad !== null),
      component: (
        <div className="space-y-4 pb-6">
          <div>
            <h3 className="text-base font-semibold text-n-900 mb-1">{t.reviewTitle}</h3>
            {detected > 0 && (
              <div className="flex items-center gap-2 mt-1.5 px-3 py-1.5 bg-success/10 border border-success/30 rounded-lg">
                <CheckCircle className="w-3.5 h-3.5 text-success" />
                <span className="text-xs text-success font-medium">
                  {c.fieldsAutoDetected.replace('{n}', String(detected)).replace('{total}', String(totalFields))}
                </span>
                <span className="text-2xs text-n-700 ml-auto flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-success" /> {c.confHighShort}
                  <span className="w-1.5 h-1.5 rounded-full bg-warning ml-1" /> {c.confMediumShort}
                </span>
              </div>
            )}
          </div>

          {unitDeclared && (
            <div role="group" aria-labelledby="generic-unit-label" className="rounded-lg border border-warning bg-warning/10 px-4 py-3 space-y-2">
              <p id="generic-unit-label" className="text-sm text-n-1000">
                {(unitDeclared === 'miles' ? t.unitAskMiles : t.unitAskMillones)} *
              </p>
              <div className="flex gap-1.5 flex-wrap">
                {UNIDADES_MONETARIAS.map(u => (
                  <button key={u} type="button" aria-pressed={unidad === u} onClick={() => setUnidad(u)}
                    className={cn('px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors',
                      unidad === u ? 'border-n-900 bg-n-900 text-n-0' : 'border-n-300 text-n-800 hover:border-n-500')}
                  >{t.units[u]}</button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="generic-name" className="text-xs font-medium text-n-600 flex items-center gap-0.5 mb-1">
                {c.companyName} * <ConfidenceDot level={confidence.name} c={c} />
              </label>
              <input id="generic-name" type="text" value={company.name} onChange={e => setCompany(prev => ({ ...prev, name: e.target.value }))}
                className={cn('w-full border rounded-lg px-3 py-2 text-sm text-n-900 focus:border-n-900 focus:outline-none transition-colors',
                  !company.name && !skippedUpload && extractionState.status === 'done' ? 'border-danger/50' : 'border-n-200')}
                placeholder={t.companyPlaceholder} />
            </div>
            <div>
              <label htmlFor="generic-nit" className="text-xs font-medium text-n-600 flex items-center gap-0.5 mb-1">
                {c.nit} * <ConfidenceDot level={confidence.nit} c={c} />
              </label>
              <input id="generic-nit" type="text" value={company.nit} onChange={e => setCompany(prev => ({ ...prev, nit: formatNit(e.target.value) }))}
                className={cn('w-full border rounded-lg px-3 py-2 text-sm text-n-900 font-[family-name:var(--font-geist-mono)] focus:border-n-900 focus:outline-none transition-colors',
                  !company.nit && !skippedUpload && extractionState.status === 'done' ? 'border-danger/50' : 'border-n-200')}
                placeholder={c.nitPlaceholder} />
            </div>
            <div>
              <span id="generic-entity-type-label" className="text-xs font-medium text-n-600 flex items-center gap-0.5 mb-1">
                {t.entityTypeLabel} <ConfidenceDot level={confidence.entityType} c={c} />
              </span>
              <div role="group" aria-labelledby="generic-entity-type-label" className="flex gap-1.5 flex-wrap">
                {/* 'SAS' | 'SA' | 'LTDA' | 'SCS' son formas societarias
                    colombianas: valor y etiqueta coinciden. Sólo 'Otro' es copy. */}
                {['SAS', 'SA', 'LTDA', 'SCS', 'otro'].map(v => (
                  <button key={v} type="button" aria-pressed={company.entityType === v} onClick={() => setCompany(prev => ({ ...prev, entityType: v }))}
                    className={cn('px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors',
                      company.entityType === v ? 'border-n-900 bg-n-900 text-n-0' : 'border-n-200 text-n-600 hover:border-n-400')}
                  >{v === 'otro' ? c.other : v}</button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="generic-period" className="text-xs font-medium text-n-600 flex items-center gap-0.5 mb-1">
                {t.fiscalPeriodLabel} <ConfidenceDot level={confidence.fiscalPeriod} c={c} />
              </label>
              <input id="generic-period" type="text" value={period} onChange={e => setPeriod(e.target.value)}
                className="w-full border border-n-200 rounded-lg px-3 py-2 text-sm text-n-900 font-[family-name:var(--font-geist-mono)] focus:border-n-900 focus:outline-none transition-colors"
                placeholder="2025" />
            </div>
            <div>
              <label htmlFor="generic-city" className="text-xs font-medium text-n-600 flex items-center gap-0.5 mb-1">
                {c.city} <ConfidenceDot level={confidence.city} c={c} />
              </label>
              <input id="generic-city" type="text" value={company.city} onChange={e => setCompany(prev => ({ ...prev, city: e.target.value }))}
                className="w-full border border-n-200 rounded-lg px-3 py-2 text-sm text-n-900 focus:border-n-900 focus:outline-none transition-colors"
                placeholder={t.cityPlaceholder} />
            </div>
            <div>
              <label htmlFor="generic-sector" className="text-xs font-medium text-n-600 flex items-center gap-0.5 mb-1">
                {c.sector}
              </label>
              <input id="generic-sector" type="text" value={company.sector} onChange={e => setCompany(prev => ({ ...prev, sector: e.target.value }))}
                className="w-full border border-n-200 rounded-lg px-3 py-2 text-sm text-n-900 focus:border-n-900 focus:outline-none transition-colors"
                placeholder={t.sectorPlaceholder} />
            </div>
          </div>

          <div>
            <label htmlFor="generic-instructions" className="text-xs font-medium text-n-600 mb-1 block">{t.instructionsLabel}</label>
            <textarea id="generic-instructions" value={instructions} onChange={e => setInstructions(e.target.value)} maxLength={1000} rows={2}
              className="w-full border border-n-200 rounded-lg px-3 py-2 text-sm text-n-900 placeholder:text-n-400 focus:border-n-900 focus:outline-none transition-colors resize-none"
              placeholder={t.instructionsPlaceholder} />
          </div>
        </div>
      ),
    },

    // Step 3: Preview + Launch
    {
      id: 'preview',
      label: t.stepConfirm,
      isValid: true,
      component: (
        <div className="space-y-5 pb-6">
          <div>
            <h3 className="text-base font-semibold text-n-900 mb-1">{title}</h3>
            <p className="text-xs text-n-600">{subtitle}</p>
          </div>

          {/* Company summary */}
          <div className="bg-n-50 border border-n-200 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-2">
              <Building2 className="w-4 h-4 text-n-600" />
              <span className="text-xs font-semibold text-n-900 uppercase tracking-wider">{t.companyBlockTitle}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <div><span className="text-n-600">{c.companyName}:</span> <span className="text-n-900 font-medium">{company.name || '—'}</span></div>
              <div><span className="text-n-600">{c.nit}:</span> <span className="text-n-900 font-[family-name:var(--font-geist-mono)]">{company.nit || '—'}</span></div>
              <div><span className="text-n-600">{c.stepType}:</span> <span className="text-n-900">{company.entityType === 'otro' ? c.other : company.entityType}</span></div>
              <div><span className="text-n-600">{c.period}:</span> <span className="text-n-900 font-[family-name:var(--font-geist-mono)]">{period}</span></div>
            </div>
          </div>

          <p role="status" className="text-sm text-n-800">
            {pipeline ? t.modeReport : t.modeChat[caseType === 'fiscal_audit_opinion' ? 'opinion' : caseType === 'feasibility_study' ? 'project' : 'document']}
          </p>

          {/* Pipeline */}
          <div className="bg-n-0 border border-n-200 rounded-xl p-4">
            <span className="text-2xs font-bold text-n-700 uppercase tracking-wider font-[family-name:var(--font-geist-mono)]">
              {t.pipelineTitle}
            </span>
            <div className="flex items-center gap-2 mt-3 overflow-x-auto styled-scrollbar pb-2">
              {agents.map((agent, i) => (
                <div key={i} className="flex items-center">
                  <div className="rounded-lg border-2 border-gold-500/30 bg-gold-500/10 px-3 py-2 min-w-[110px] text-center">
                    <p className="text-2xs font-bold text-gold-700 font-[family-name:var(--font-geist-mono)]">{t.agentN.replace('{n}', String(i + 1))}</p>
                    <p className="text-xs font-medium text-gold-700 mt-0.5">{agent}</p>
                  </div>
                  {i < agents.length - 1 && <ChevronRight className="w-4 h-4 text-n-500 mx-1 shrink-0" aria-hidden="true" />}
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 text-2xs text-n-600">
            <span>{t.modelInfo}</span>
          </div>
          <p className="text-2xs text-n-600">{t.piiNotice}</p>
        </div>
      ),
    },
  ];

  return (
    <StepWizard
      steps={steps}
      currentStep={currentStep}
      onNext={() => setCurrentStep(s => Math.min(s + 1, steps.length - 1))}
      onBack={() => setCurrentStep(s => Math.max(s - 1, 0))}
      onSubmit={handleSubmit}
      submitLabel={(pipeline ? t.submitReport : t.submitLabel).replace('{title}', title)}
    />
  );
}
