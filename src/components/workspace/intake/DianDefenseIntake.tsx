'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import {
  FileWarning,
  FileSearch,
  AlertTriangle,
  FileCheck,
  Clock,
  HelpCircle,
  Upload,
  CheckCircle,
  AlertCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { StepWizard, FileUploadZone } from '@/design-system';
import type { WizardStep } from '@/design-system';
import type { DianDefenseIntake as DianDefenseIntakeType } from '@/types/platform';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useLanguage } from '@/context/LanguageContext';
import { dict } from '@/lib/i18n/dictionaries';
import { useIntakePersistence } from './useIntakePersistence';
import { IntakePreview } from './IntakePreview';
import { useDocumentExtraction, type FieldConfidence } from './useDocumentExtraction';

// ─── Constants ───────────────────────────────────────────────────────────────

/**
 * Sólo la identidad del acto (valor de enum + icono) vive en el componente.
 * La etiqueta y la descripción viajan por `intake.dian.actTypes`: son copy y
 * cambian con el idioma; el valor persistido en el borrador NO puede cambiar.
 */
const ACT_TYPES = [
  { value: 'requerimiento_ordinario' as const, icon: FileSearch },
  { value: 'requerimiento_especial' as const, icon: FileWarning },
  { value: 'pliego_cargos' as const, icon: AlertTriangle },
  { value: 'liquidacion_oficial' as const, icon: FileCheck },
  { value: 'emplazamiento' as const, icon: Clock },
  { value: 'otro' as const, icon: HelpCircle },
];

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

// ─── Confidence Dot ─────────────────────────────────────────────────────────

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

// ─── Component ───────────────────────────────────────────────────────────────

export function DianDefenseIntake() {
  const { startNewConsultation, setIntakeModalOpen, clearIntakeDraft, setActiveMode } =
    useWorkspace();
  const { state: extractionState, uploadAndExtract, reset: resetExtraction } = useDocumentExtraction();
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
        setValues(prev => ({ ...prev, taxes: detectedTaxes }));
      }

      // Detect amounts (COP patterns)
      const amountMatch = extractionState.extracted.rawText.match(/\$[\s]*([0-9.,]+)/);
      if (amountMatch) {
        const digits = amountMatch[1].replace(/\./g, '').replace(',', '');
        const amount = parseInt(digits, 10);
        if (amount > 0) updateField('disputedAmount', amount);
      }

      // Detect expediente number
      const expedienteMatch = extractionState.extracted.rawText.match(/(?:expediente|radicado|auto)[:\s#]*([0-9-]{6,})/i);
      if (expedienteMatch) {
        updateField('expedienteNumber', expedienteMatch[1]);
      }

      // Detect deadlines (date patterns like DD/MM/YYYY or YYYY-MM-DD)
      const dateMatch = extractionState.extracted.rawText.match(/(?:plazo|termino|vence|fecha\s*limite|responder\s*antes)[:\s]*(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})/i);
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
    startNewConsultation('dian-defense');
    setActiveMode('chat');
    clearIntakeDraft('dian_defense');
    setIntakeModalOpen(false);
  }, [startNewConsultation, setActiveMode, clearIntakeDraft, setIntakeModalOpen]);

  // Confidence tracking for extracted fields
  const extractedConfidence: Record<string, FieldConfidence> = {};
  if (extractionState.status === 'done' && extractionState.extracted) {
    const text = extractionState.extracted.rawText.toLowerCase();
    if (/requerimiento|pliego|liquidacion|emplazamiento/.test(text)) extractedConfidence.actType = 'high';
    if (/\biva\b|\brenta\b|\bretencion\b|\bica\b/.test(text)) extractedConfidence.taxes = 'high';
    if (/\$[\s]*[0-9.,]+/.test(extractionState.extracted.rawText)) extractedConfidence.disputedAmount = 'medium';
    if (/expediente|radicado/.test(text)) extractedConfidence.expedienteNumber = 'medium';
    if (/plazo|termino|vence|fecha\s*limite/.test(text)) extractedConfidence.responseDeadline = 'medium';
  }
  const detected = Object.values(extractedConfidence).filter(c => c === 'high' || c === 'medium').length;
  const totalFields = 5;

  // ─── Step 1: Upload Document ──────────────────────────────────────────────

  const stepUpload = (
    <div className="space-y-4 pb-6">
      <div>
        <h3 className="text-base font-semibold text-n-900 mb-1">{c.uploadTitle}</h3>
        <p className="text-xs text-n-600">{t.uploadSubtitle}</p>
      </div>

      {extractionState.status === 'done' && extractionState.extracted ? (
        <div className="space-y-3">
          <div className="border border-success/30 bg-success/10 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-2">
              <CheckCircle className="w-4 h-4 text-success" />
              <span className="text-sm font-semibold text-success">{extractionState.fileName}</span>
            </div>
            <p className="text-xs text-n-700">
              {c.fieldsDetected.replace('{n}', String(detected)).replace('{total}', String(totalFields))}
            </p>
          </div>
          <button type="button" onClick={resetExtraction} className="text-xs text-n-700 hover:text-n-1000 transition-colors">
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
          accept=".pdf,.docx,.doc,.xlsx,.xls,.csv,.jpg,.jpeg,.png"
          onUpload={uploadAndExtract}
          maxSizeMB={100}
          label={c.dropzoneLabel}
          sublabel={t.dropzoneSublabel}
        />
      )}

      {extractionState.status === 'idle' && (
        <button
          type="button"
          onClick={() => { setSkippedUpload(true); setStep(1); }}
          className="text-xs text-n-700 hover:text-n-1000 transition-colors block mx-auto"
        >
          {c.manualFill}
        </button>
      )}
    </div>
  );

  // ─── Step 2: Tipo de Acto (review) ────────────────────────────────────────

  const step1 = (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-n-900 mb-1">{t.actStepTitle}</h3>
        <p className="text-xs text-n-700">{t.actStepDesc}</p>
        {detected > 0 && !skippedUpload && (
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
      <div className="grid grid-cols-2 gap-3">
        {ACT_TYPES.map((act) => {
          const selected = values.actType === act.value;
          const Icon = act.icon;
          return (
            <button
              key={act.value}
              type="button"
              aria-pressed={selected}
              onClick={() => updateField('actType', act.value)}
              className={cn(
                'flex items-start gap-3 p-4 rounded-lg border-2 text-left transition-all',
                selected
                  ? 'border-gold-500 bg-gold-500/10'
                  : 'border-n-200 hover:border-n-300 bg-n-0',
              )}
            >
              <div
                className={cn(
                  'w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5',
                  selected ? 'border-gold-500' : 'border-n-300',
                )}
              >
                {selected && <div className="w-2.5 h-2.5 rounded-full bg-gold-500" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <Icon
                    className={cn(
                      'w-4 h-4 shrink-0',
                      selected ? 'text-gold-500' : 'text-n-600',
                    )}
                  />
                  <span className="text-sm font-medium text-n-900">{t.actTypes[act.value].label}</span>
                  {selected && <ConfidenceDot level={extractedConfidence.actType} c={c} />}
                </div>
                <p className="text-xs-mono text-n-700 leading-relaxed">
                  {t.actTypes[act.value].description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  // ─── Step 3: Detalles ──────────────────────────────────────────────────────

  const step2 = (
    <div className="space-y-5">
      <div>
        <h3 className="text-sm font-semibold text-n-900 mb-1">{t.detailsTitle}</h3>
        <p className="text-xs text-n-700">{t.detailsDesc}</p>
      </div>

      {/* Impuestos involucrados */}
      <div>
        <span id="dian-taxes-label" className="block text-xs font-medium text-n-600 mb-2 flex items-center gap-0.5">
          {t.taxesLabel} <ConfidenceDot level={extractedConfidence.taxes} c={c} />
        </span>
        <div role="group" aria-labelledby="dian-taxes-label" className="flex flex-wrap gap-2">
          {TAX_VALUES.map((val) => {
            const active = values.taxes.includes(val);
            return (
              <button
                key={val}
                type="button"
                aria-pressed={active}
                onClick={() => toggleTax(val)}
                className={cn(
                  'px-3 py-1.5 rounded-full text-xs font-medium border transition-colors',
                  active
                    ? 'bg-n-900 text-n-0 border-n-900'
                    : 'bg-n-0 text-n-600 border-n-200 hover:border-n-400',
                )}
              >
                {t.taxOptions[val]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Periodo */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="dian-period-start" className="block text-xs font-medium text-n-600 mb-1.5">{c.periodFrom}</label>
          <input
            id="dian-period-start"
            type="month"
            value={values.periodStart}
            onChange={(e) => updateField('periodStart', e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-n-200 text-sm text-n-900 focus:outline-none focus:border-gold-500 focus:ring-1 focus:ring-gold-500"
          />
        </div>
        <div>
          <label htmlFor="dian-period-end" className="block text-xs font-medium text-n-600 mb-1.5">{c.periodTo}</label>
          <input
            id="dian-period-end"
            type="month"
            value={values.periodEnd}
            onChange={(e) => updateField('periodEnd', e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-n-200 text-sm text-n-900 focus:outline-none focus:border-gold-500 focus:ring-1 focus:ring-gold-500"
          />
        </div>
      </div>

      {/* Monto en disputa */}
      <div>
        <label htmlFor="dian-disputed-amount" className="block text-xs font-medium text-n-600 mb-1.5 flex items-center gap-0.5">
          {t.disputedAmountLabel} <ConfidenceDot level={extractedConfidence.disputedAmount} c={c} />{' '}
          <span className="text-n-600 font-normal ml-1">{c.optional}</span>
        </label>
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-n-600">$</span>
          <input
            id="dian-disputed-amount"
            type="text"
            inputMode="numeric"
            value={displayCOP(values.disputedAmount)}
            onChange={(e) => updateField('disputedAmount', formatCOPInput(e.target.value))}
            placeholder="0"
            className="w-full pl-7 pr-3 py-2 rounded-lg border border-n-200 text-sm text-n-900 focus:outline-none focus:border-gold-500 focus:ring-1 focus:ring-gold-500"
          />
        </div>
      </div>

      {/* Fecha limite de respuesta */}
      <div>
        <label htmlFor="dian-response-deadline" className="block text-xs font-medium text-n-600 mb-1.5 flex items-center gap-0.5">
          {t.deadlineLabel} <ConfidenceDot level={extractedConfidence.responseDeadline} c={c} />{' '}
          <span className="text-danger ml-1">*</span>
        </label>
        <input
          id="dian-response-deadline"
          type="date"
          value={values.responseDeadline}
          onChange={(e) => updateField('responseDeadline', e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-n-200 text-sm text-n-900 focus:outline-none focus:border-gold-500 focus:ring-1 focus:ring-gold-500"
        />
      </div>

      {/* Numero de expediente */}
      <div>
        <label htmlFor="dian-expediente-number" className="block text-xs font-medium text-n-600 mb-1.5 flex items-center gap-0.5">
          {t.expedienteLabel} <ConfidenceDot level={extractedConfidence.expedienteNumber} c={c} />{' '}
          <span className="text-n-600 font-normal ml-1">{c.optional}</span>
        </label>
        <input
          id="dian-expediente-number"
          type="text"
          value={values.expedienteNumber ?? ''}
          onChange={(e) => updateField('expedienteNumber', e.target.value)}
          placeholder={t.expedientePlaceholder}
          className="w-full px-3 py-2 rounded-lg border border-n-200 text-sm text-n-900 focus:outline-none focus:border-gold-500 focus:ring-1 focus:ring-gold-500"
        />
      </div>
    </div>
  );

  // ─── Step 4: Documentos ────────────────────────────────────────────────────

  const step3 = (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-n-900 mb-1">{c.supportDocsTitle}</h3>
        <p className="text-xs text-n-700">{t.docsDesc}</p>
      </div>
      <FileUploadZone
        onUpload={async (_file: File) => { await new Promise((resolve) => setTimeout(resolve, 800)); }}
        label={t.docsLabel}
        sublabel={c.fileTypesHint}
        accept=".pdf,.docx,.doc,.xlsx,.xls,.csv,.jpg,.jpeg,.png"
        maxSizeMB={100}
      />
    </div>
  );

  // ─── Step 5: Preview ───────────────────────────────────────────────────────

  const step4 = (
    <IntakePreview
      caseType="dian_defense"
      data={values}
      onBack={() => setStep(3)}
      onSubmit={handleSubmit}
    />
  );

  // ─── Wizard Steps ──────────────────────────────────────────────────────────

  const steps: WizardStep[] = [
    { id: 'upload', label: c.stepDocument, isValid: extractionState.status === 'done' || skippedUpload, component: stepUpload },
    { id: 'act-type', label: t.stepActType, isValid: !!values.actType, component: step1 },
    {
      id: 'details',
      label: c.stepDetails,
      isValid: !!values.responseDeadline && values.taxes.length > 0,
      component: step2,
    },
    { id: 'documents', label: c.stepDocuments, isValid: true, component: step3 },
    { id: 'preview', label: c.stepPreview, isValid: true, component: step4 },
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
