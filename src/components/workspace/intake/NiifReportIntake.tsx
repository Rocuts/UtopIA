'use client';

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';
import { StepWizard, type WizardStep } from '@/design-system/components/StepWizard';
import type {
  NiifReportIntake as NiifReportIntakeType,
  CompanyMetadata,
  NiifOutputOptions,
} from '@/types/platform';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useLanguage } from '@/context/LanguageContext';
import { useModoSinBase } from '@/context/ModoSinBaseContext';
import { dict } from '@/lib/i18n/dictionaries';
import { useIntakePersistence } from './useIntakePersistence';
import { useDocumentExtraction } from './useDocumentExtraction';
import type { FieldConfidence } from './useDocumentExtraction';
import { IntakePreview } from './IntakePreview';
import { HechosEmpresaConfirm } from './HechosEmpresaConfirm';
import {
  applyIntakeDirectives,
  collectMissingRequired,
  isUnitPending,
  missingRequiredLabels,
  normalizeRegimenTributario,
  resolveExtractedFiscalPeriod,
  resolveNiifRawData,
} from './niifIntakeValidation';
import { RegimenTributarioSelector } from './RegimenTributarioSelector';
import { UnitConfirmationPanel } from './UnitConfirmationPanel';
import { MaturityOverridesEditor } from './MaturityOverridesEditor';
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
  TEXTAREA,
} from './pieces';
import type { UnidadMonetaria, Vencimiento } from '@/lib/upload/ingest-directives';

/** 'otro' es la única forma societaria cuyo nombre se traduce. */
const ENTITY_VALUES: Array<CompanyMetadata['entityType']> = ['SAS', 'SA', 'LTDA', 'SCS', 'otro'];

/** Se guarda el valor en español; el segundo texto es sólo para la interfaz en inglés. */
const SECTORS: ReadonlyArray<readonly [value: string, en: string]> = [
  ['Comercio', 'Retail and wholesale'],
  ['Servicios', 'Services'],
  ['Manufactura', 'Manufacturing'],
  ['Tecnología', 'Technology'],
  ['Construcción', 'Construction'],
  ['Salud', 'Health care'],
  ['Educación', 'Education'],
  ['Agropecuario', 'Agriculture'],
  ['Transporte', 'Transport'],
  ['Financiero', 'Financial'],
  ['Minero-energético', 'Mining and energy'],
  ['Inmobiliario', 'Real estate'],
  ['Otro', 'Other'],
];

const OUTPUT_KEYS: Array<keyof NiifOutputOptions> = [
  'financialStatements',
  'kpiDashboard',
  'cashFlowProjection',
  'breakevenAnalysis',
  'notesToFinancialStatements',
  'shareholdersMinutes',
  'auditPipeline',
  'metaAudit',
  'excelExport',
  'comparativeAnalysis',
];

const DEFAULT_COMPANY: CompanyMetadata = {
  name: '',
  nit: '',
  entityType: 'SAS',
  sector: '',
  city: '',
  legalRepresentative: '',
  accountant: '',
  fiscalAuditor: '',
  // Sin dato → se evalúa como régimen ordinario (V10 exigido).
  regimenTributario: null,
};

const DEFAULT_OUTPUT_OPTIONS: NiifOutputOptions = {
  financialStatements: true,
  kpiDashboard: true,
  cashFlowProjection: true,
  breakevenAnalysis: true,
  notesToFinancialStatements: true,
  shareholdersMinutes: true,
  auditPipeline: true,
  metaAudit: true,
  excelExport: true,
  comparativeAnalysis: true,
};

const DEFAULT_VALUES: NiifReportIntakeType = {
  caseType: 'niif_report',
  company: DEFAULT_COMPANY,
  niifGroup: 2,
  fiscalPeriod: String(new Date().getFullYear() - 1),
  comparativePeriod: '',
  rawData: '',
  outputOptions: DEFAULT_OUTPUT_OPTIONS,
  specialInstructions: '',
};

/** Datos que se buscan en el documento. */
const TRACKED_FIELDS = [
  'name',
  'nit',
  'entityType',
  'sector',
  'city',
  'legalRepresentative',
  'accountant',
  'fiscalAuditor',
  'fiscalPeriod',
  'niifGroup',
];

function formatNIT(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 10)}`;
}

export function NiifReportIntake() {
  const {
    startNewConsultation,
    setIntakeModalOpen,
    clearIntakeDraft,
    setActiveMode,
    setPipelineInput,
    setPipelineState,
  } = useWorkspace();
  const { language } = useLanguage();
  const sinBase = useModoSinBase();
  const t = dict[language].niifIntake;
  const c = dict[language].intake.common;
  const preview = dict[language].intake.preview;
  const [step, setStep] = useState(0);
  const [values, setValues] = useIntakePersistence('niif_report', DEFAULT_VALUES);
  const [skippedUpload, setSkippedUpload] = useState(false);
  // Hechos del negocio EXCLUIDOS de esta corrida (confirmación pre-reporte). Efímero.
  const [excludedFactIds, setExcludedFactIds] = useState<string[]>([]);
  const extraction = useDocumentExtraction();
  const { state: extractionState, confirmUnit } = extraction;
  // P4-b: excepciones de vencimiento por cuenta (opcionales). Efímeras como
  // `excludedFactIds`: viajan como directiva en `rawData` al enviar.
  const [maturityOverrides, setMaturityOverrides] = useState<Record<string, Vencimiento>>({});
  // P4-a: unidad de un balance PEGADO a mano ('' = sin confirmar: pesos). La
  // de un archivo la confirma /api/upload y ya viene en el texto extraído.
  const [manualUnit, setManualUnit] = useState<UnidadMonetaria | ''>('');

  // Derive confidence map: when extraction is done, use it; otherwise all 'none'
  const confidenceMap: Record<string, FieldConfidence> | undefined =
    extractionState.status === 'done' ? extractionState.extracted?.confidence : undefined;

  const getFieldConfidence = useCallback(
    (field: string): FieldConfidence => {
      if (skippedUpload || extractionState.status !== 'done') return 'none';
      return confidenceMap?.[field] ?? 'none';
    },
    [skippedUpload, extractionState.status, confidenceMap],
  );

  // Auto-advance to step 2 when extraction completes — guarded by a ref
  // so debounced re-renders (e.g. autosave from useIntakePersistence) can't
  // re-trigger prefill and yank the user back mid-edit.
  const hasAutoAdvancedRef = useRef(false);
  // Snapshot the step at the moment extraction starts. Auto-advance only
  // fires if the user is still on step 0 when OCR finishes — otherwise we'd
  // pull them back from a step they're already editing.
  const stepAtUploadRef = useRef(0);
  // true cuando el usuario eligió el periodo fiscal a mano en esta sesión del
  // intake: su elección gana sobre el periodo extraído del balance.
  const fiscalPeriodEditedRef = useRef(false);
  const { status: extractionStatus, extracted } = extractionState;
  useEffect(() => {
    if (extractionStatus === 'idle') {
      hasAutoAdvancedRef.current = false;
      return;
    }
    if (extractionStatus === 'uploading' || extractionStatus === 'extracting') {
      stepAtUploadRef.current = step;
    }
    if (extractionStatus === 'done' && extracted && !hasAutoAdvancedRef.current) {
      hasAutoAdvancedRef.current = true;

      // Pre-fill values from extraction — but never overwrite a field the
      // user already typed. OCR runs async; if they jumped ahead and started
      // filling fields manually, their input wins.
      setValues((prev) => {
        const updatedCompany = { ...prev.company };
        const fillIfEmpty = <K extends keyof CompanyMetadata>(
          key: K,
          value: CompanyMetadata[K] | undefined,
        ) => {
          if (value && !String(prev.company[key] ?? '').trim()) {
            updatedCompany[key] = value;
          }
        };

        fillIfEmpty('name', extracted.company.name);
        fillIfEmpty('nit', extracted.company.nit);
        fillIfEmpty('entityType', extracted.company.entityType);
        fillIfEmpty('sector', extracted.company.sector);
        fillIfEmpty('city', extracted.company.city);
        fillIfEmpty('legalRepresentative', extracted.company.legalRepresentative);
        fillIfEmpty('accountant', extracted.company.accountant);
        fillIfEmpty('fiscalAuditor', extracted.company.fiscalAuditor);

        return {
          ...prev,
          company: updatedCompany,
          // pipeline-flujo-17: el periodo del balance sustituye al valor por
          // defecto (año actual − 1) salvo edición explícita del usuario; el
          // servidor sella el informe si el intake y el balance difieren.
          fiscalPeriod: resolveExtractedFiscalPeriod({
            current: prev.fiscalPeriod,
            extracted: extracted.fiscalPeriod,
            userEdited: fiscalPeriodEditedRef.current,
          }),
          niifGroup: extracted.niifGroup && !prev.niifGroup ? extracted.niifGroup : prev.niifGroup,
          rawData: extracted.rawText || prev.rawData,
        };
      });

      // Only auto-advance if the user hasn't already moved past the upload
      // step. If they skipped manually or are filling step 1+, leave them be.
      if (stepAtUploadRef.current === 0 && step === 0) {
        const timer = setTimeout(() => setStep(1), 800);
        return () => clearTimeout(timer);
      }
    }
  }, [extractionStatus, extracted, setValues, step]);

  const updateCompany = useCallback(
    <K extends keyof CompanyMetadata>(key: K, val: CompanyMetadata[K]) => {
      setValues((prev) => ({
        ...prev,
        company: { ...prev.company, [key]: val },
      }));
    },
    [setValues],
  );

  const updateField = useCallback(
    <K extends keyof NiifReportIntakeType>(key: K, val: NiifReportIntakeType[K]) => {
      setValues((prev) => ({ ...prev, [key]: val }));
    },
    [setValues],
  );

  const toggleOutput = useCallback(
    (key: keyof NiifOutputOptions) => {
      setValues((prev) => ({
        ...prev,
        outputOptions: {
          ...prev.outputOptions,
          [key]: !prev.outputOptions[key],
        },
      }));
    },
    [setValues],
  );

  const handleSkipUpload = useCallback(() => {
    setSkippedUpload(true);
    setStep(1);
  }, []);

  // Datos contables efectivos. Una sola fuente de verdad para el submit, el
  // banner de faltantes y la validación del wizard (antes cada uno decidía por
  // su cuenta y el desfase dejaba pasar corridas sin balance).
  const extractedRawText =
    extractionState.status === 'done' ? extractionState.extracted?.rawText : undefined;
  const resolvedRawData = resolveNiifRawData(extractedRawText, values.rawData);
  // Balance de un borrador (p. ej. de una corrida que falló): se puede seguir con
  // él. Al reemplazarlo hay que esperar a que el archivo nuevo quede leído.
  const keepsBalance =
    extractionState.status === 'idle' && !skippedUpload && Boolean(values.rawData?.trim());
  // P4-a: unidad declarada por el archivo subido y su confirmación.
  const unitInfo =
    extractionState.status === 'done' && !skippedUpload
      ? (extractionState.extracted?.unit ?? null)
      : null;
  // ICU-04: también mientras una (re)confirmación está en vuelo o falló: el
  // texto aún lleva la unidad anterior.
  const unitPending = !skippedUpload && isUnitPending(extractionState);

  const handleSubmit = useCallback(() => {
    const extractedRaw =
      extractionState.status === 'done' ? extractionState.extracted?.rawText : undefined;
    // Confirmaciones del intake (P4) escritas como directivas en `rawData`:
    // /niif, Stage 0 y /export re-derivan el balance de este mismo texto.
    const finalRawData = applyIntakeDirectives(resolveNiifRawData(extractedRaw, values.rawData), {
      vencimientos: maturityOverrides,
      unidadConfirmada: extractedRaw ? undefined : manualUnit || undefined,
    });

    // Guarda dura: el backend exige rawData.min(1). Sin esto el usuario llegaba
    // al final del wizard y recibía un HTTP 400 críptico.
    if (!finalRawData) return;
    // Unidad declarada sin confirmar: /niif respondería 422 (recalculo-final-03).
    // Con una reconfirmación en vuelo (o fallida) el texto lleva la unidad
    // anterior: no se envía con una unidad distinta de la elegida (ICU-04).
    if (isUnitPending(extractionState)) return;

    const finalIntake: NiifReportIntakeType = {
      ...values,
      rawData: finalRawData,
      excludedFactIds,
    };

    startNewConsultation('financial-report');
    setPipelineInput(finalIntake);
    setPipelineState({
      mode: 'running',
      currentStage: 1,
      stageLabels: ['Analista NIIF', 'Director de Estrategia', 'Gobierno Corporativo'],
      completedStages: [],
      auditorsStarted: [],
      auditorsComplete: [],
      auditFindings: {},
      startedAt: new Date(),
    });
    setActiveMode('pipeline');
    clearIntakeDraft('niif_report');
    setIntakeModalOpen(false);
  }, [
    values,
    excludedFactIds,
    maturityOverrides,
    manualUnit,
    extractionState,
    startNewConsultation,
    setPipelineInput,
    setPipelineState,
    setActiveMode,
    clearIntakeDraft,
    setIntakeModalOpen,
  ]);

  // Generate year options
  const currentYear = new Date().getFullYear();
  const baseYears = Array.from({ length: 6 }, (_, i) => currentYear - i);
  // El periodo extraído del balance puede quedar fuera de la ventana de 6
  // años: se añade como opción para que el select no lo muestre vacío.
  const selectedYear = Number(values.fiscalPeriod);
  const years =
    /^\d{4}$/.test(values.fiscalPeriod ?? '') && !baseYears.includes(selectedYear)
      ? [...baseYears, selectedYear].sort((a, b) => b - a)
      : baseYears;

  // Required fields missing in step 2. Drives the red banner and aria-invalid hints.
  const missingRequired = useMemo(
    () =>
      collectMissingRequired(
        {
          company: values.company,
          fiscalPeriod: values.fiscalPeriod,
          niifGroup: values.niifGroup,
        },
        resolvedRawData,
        { unitPending, labels: missingRequiredLabels(t) },
      ),
    [values.company, values.fiscalPeriod, values.niifGroup, resolvedRawData, unitPending, t],
  );

  const found = TRACKED_FIELDS.filter((field) => {
    const level = getFieldConfidence(field);
    return level === 'high' || level === 'medium';
  }).length;
  const sector = values.company.sector ?? '';

  // ─── Datos ────────────────────────────────────────────────────────────────

  const stepData = (
    <div className="max-w-2xl space-y-10">
      {/* Lo que falta, sin importar si hubo documento o no. */}
      {missingRequired.length > 0 && (
        <div
          id="niif-required-errors"
          role="alert"
          className="bg-notice px-4 py-3 text-sm text-n-1000"
        >
          <p className="font-medium">
            {t.missingBanner.replace('{n}', String(missingRequired.length))}
          </p>
          <ul className="mt-1 list-disc pl-5">
            {missingRequired.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        </div>
      )}
      <FoundNote found={found} total={TRACKED_FIELDS.length} c={c} />

      {/* El balance se pide aquí, donde todavía se puede corregir: el servidor
          rechaza una corrida sin datos contables. */}
      <section className="space-y-4">
        <StepHeading title={t.rawDataTitle} />
        {extractedRawText ? (
          <>
            <p className="text-md text-n-1000">{t.rawDataFromFile}</p>
            {/* P4-a: el archivo declara "en miles / millones" → confirmación explícita. */}
            {unitInfo && (unitInfo.declared || unitInfo.confirmed) && (
              <UnitConfirmationPanel
                unit={unitInfo}
                status={extractionState.unitConfirmation.status}
                error={extractionState.unitConfirmation.error}
                onConfirm={(u) => void confirmUnit(u)}
                t={t}
              />
            )}
          </>
        ) : (
          <>
            <div>
              <label htmlFor="niif-raw-data" className={LABEL}>
                {t.rawDataHint}
              </label>
              <textarea
                id="niif-raw-data"
                value={values.rawData ?? ''}
                onChange={(e) => updateField('rawData', e.target.value)}
                placeholder={t.rawDataPlaceholder}
                rows={7}
                aria-invalid={!resolvedRawData}
                aria-describedby={!resolvedRawData ? 'niif-required-errors' : undefined}
                className={cn(TEXTAREA, 'font-code text-sm')}
              />
              {!resolvedRawData && <p className="mt-1 text-sm text-danger">{t.rawDataMissing}</p>}
            </div>
            {/* P4-a: unidad de los importes pegados; sin elección = pesos. */}
            <div>
              <label htmlFor="niif-manual-unit" className={LABEL}>
                {t.unitManualLabel}
              </label>
              <select
                id="niif-manual-unit"
                value={manualUnit}
                onChange={(e) => setManualUnit(e.target.value as UnidadMonetaria | '')}
                className={FIELD}
              >
                <option value="">{t.unitManualNone}</option>
                <option value="pesos">{t.unitPesos}</option>
                <option value="miles">{t.unitMiles}</option>
                <option value="millones">{t.unitMillones}</option>
              </select>
            </div>
          </>
        )}
        {/* P4-b: excepciones de vencimiento por cuenta (opcional). */}
        <MaturityOverridesEditor value={maturityOverrides} onChange={setMaturityOverrides} t={t} />
      </section>

      <section className="space-y-6">
        <StepHeading title={t.periodTitle}>{t.periodHint}</StepHeading>
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <label htmlFor="niif-fiscal-period" className={LABEL}>
              {t.missingFiscalPeriod} <Hint>{c.required}</Hint>
              <SourceNote level={getFieldConfidence('fiscalPeriod')} c={c} />
            </label>
            <select
              id="niif-fiscal-period"
              value={values.fiscalPeriod}
              onChange={(e) => {
                fiscalPeriodEditedRef.current = true;
                updateField('fiscalPeriod', e.target.value);
              }}
              aria-invalid={!values.fiscalPeriod}
              aria-describedby={!values.fiscalPeriod ? 'niif-required-errors' : undefined}
              className={FIELD}
            >
              <option value="">{t.chooseYear}</option>
              {years.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="niif-comparative-period" className={LABEL}>
              {preview.rowComparativePeriod} <Hint>{c.optional}</Hint>
            </label>
            <select
              id="niif-comparative-period"
              value={values.comparativePeriod ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                updateField('comparativePeriod', val || undefined);
                if (val && !values.outputOptions.comparativeAnalysis) {
                  toggleOutput('comparativeAnalysis');
                }
              }}
              className={FIELD}
            >
              <option value="">{t.noComparative}</option>
              {years.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <span id="niif-group-label" className={LABEL}>
            {c.niifGroup} <Hint>{c.required}</Hint>
            <SourceNote level={getFieldConfidence('niifGroup')} c={c} />
          </span>
          <ChoiceList
            labelledBy="niif-group-label"
            options={([1, 2, 3] as const).map((value) => ({
              value,
              label: t.groups[`g${value}`].label,
              detail: t.groups[`g${value}`].description,
            }))}
            isActive={(value) => values.niifGroup === value}
            onPick={(value) => updateField('niifGroup', value)}
          />
        </div>
      </section>

      <section className="space-y-6">
        <StepHeading title={t.companyTitle}>{t.companyHint}</StepHeading>
        <div>
          <label htmlFor="niif-company-name" className={LABEL}>
            {c.companyName} <Hint>{c.required}</Hint>
            <SourceNote level={getFieldConfidence('name')} c={c} />
          </label>
          <input
            id="niif-company-name"
            type="text"
            value={values.company.name}
            onChange={(e) => updateCompany('name', e.target.value)}
            aria-invalid={!values.company.name?.trim()}
            aria-describedby={!values.company.name?.trim() ? 'niif-required-errors' : undefined}
            placeholder={t.companyNamePlaceholder}
            className={FIELD}
          />
        </div>
        <div>
          <label htmlFor="niif-company-nit" className={LABEL}>
            {c.nit} <Hint>{c.required}</Hint>
            <SourceNote level={getFieldConfidence('nit')} c={c} />
          </label>
          <input
            id="niif-company-nit"
            type="text"
            value={values.company.nit}
            onChange={(e) => updateCompany('nit', formatNIT(e.target.value))}
            inputMode="numeric"
            maxLength={13}
            aria-invalid={!values.company.nit?.trim()}
            aria-describedby={!values.company.nit?.trim() ? 'niif-required-errors' : undefined}
            placeholder={c.nitPlaceholder}
            className={FIELD}
          />
        </div>
        <div>
          <span id="niif-entity-type-label" className={LABEL}>
            {c.entityType}
            <SourceNote level={getFieldConfidence('entityType')} c={c} />
          </span>
          <Options
            labelledBy="niif-entity-type-label"
            options={ENTITY_VALUES.map((value) => ({
              value,
              label: value === 'otro' ? c.other : value,
            }))}
            isActive={(value) => values.company.entityType === value}
            onPick={(value) => updateCompany('entityType', value)}
          />
        </div>

        {/* Régimen de renta (auditoria-calidad-31): SIMPLE no exige V10 */}
        <RegimenTributarioSelector
          value={normalizeRegimenTributario(values.company.regimenTributario)}
          onChange={(next) => updateCompany('regimenTributario', next)}
          t={t}
        />

        <div>
          <label htmlFor="niif-sector" className={LABEL}>
            {c.sector}
            <SourceNote level={getFieldConfidence('sector')} c={c} />
          </label>
          <select
            id="niif-sector"
            value={sector}
            onChange={(e) => updateCompany('sector', e.target.value)}
            className={FIELD}
          >
            <option value="">{t.chooseSector}</option>
            {/* El sector leído del documento puede no estar en la lista. */}
            {sector && !SECTORS.some(([value]) => value === sector) && (
              <option value={sector}>{sector}</option>
            )}
            {SECTORS.map(([value, en]) => (
              <option key={value} value={value}>
                {language === 'es' ? value : en}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="niif-company-city" className={LABEL}>
            {c.city}
            <SourceNote level={getFieldConfidence('city')} c={c} />
          </label>
          <input
            id="niif-company-city"
            type="text"
            value={values.company.city ?? ''}
            onChange={(e) => updateCompany('city', e.target.value)}
            placeholder={t.cityPlaceholder}
            className={FIELD}
          />
        </div>
        <div>
          <label htmlFor="niif-company-legal-rep" className={LABEL}>
            {t.legalRepresentative}
            <SourceNote level={getFieldConfidence('legalRepresentative')} c={c} />
          </label>
          <input
            id="niif-company-legal-rep"
            type="text"
            value={values.company.legalRepresentative ?? ''}
            onChange={(e) => updateCompany('legalRepresentative', e.target.value)}
            placeholder={t.fullName}
            className={FIELD}
          />
        </div>
        <div>
          <label htmlFor="niif-company-accountant" className={LABEL}>
            {t.accountant}
            <SourceNote level={getFieldConfidence('accountant')} c={c} />
          </label>
          <input
            id="niif-company-accountant"
            type="text"
            value={values.company.accountant ?? ''}
            onChange={(e) => updateCompany('accountant', e.target.value)}
            placeholder={t.fullName}
            className={FIELD}
          />
        </div>
        <div>
          <label htmlFor="niif-company-fiscal-auditor" className={LABEL}>
            {t.fiscalAuditor} <Hint>{c.optional}</Hint>
            <SourceNote level={getFieldConfidence('fiscalAuditor')} c={c} />
          </label>
          <input
            id="niif-company-fiscal-auditor"
            type="text"
            value={values.company.fiscalAuditor ?? ''}
            onChange={(e) => updateCompany('fiscalAuditor', e.target.value)}
            aria-describedby="niif-company-fiscal-auditor-hint"
            placeholder={t.fullName}
            className={FIELD}
          />
          <p
            id="niif-company-fiscal-auditor-hint"
            className="mt-1.5 text-sm leading-body text-n-700"
          >
            {t.fiscalAuditorHint}
          </p>
        </div>
      </section>
    </div>
  );

  // ─── Entregables ──────────────────────────────────────────────────────────

  const stepOutputs = (
    <div className="max-w-2xl space-y-6">
      <StepHeading title={t.outputsTitle}>{t.outputsHint}</StepHeading>
      <fieldset className="border-t border-n-900">
        <legend className="sr-only">{t.outputsTitle}</legend>
        {OUTPUT_KEYS.map((key) => {
          const blocked = key === 'comparativeAnalysis' && !values.comparativePeriod;
          return (
            <label
              key={key}
              htmlFor={`niif-output-${key}`}
              className={cn(
                'flex items-start gap-3 border-b border-n-200 px-2 py-3',
                blocked ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-n-50',
              )}
            >
              <input
                id={`niif-output-${key}`}
                type="checkbox"
                checked={values.outputOptions[key] && !blocked}
                disabled={blocked}
                onChange={() => toggleOutput(key)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-n-900"
              />
              <span className="grid min-w-0 flex-1 gap-x-6 gap-y-0.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <span className={cn('text-md', blocked ? 'text-n-700' : 'text-n-1000')}>
                  {preview.outputLabels[key]}
                </span>
                <span className="text-sm leading-body text-n-700">
                  {blocked ? t.needsComparative : t.outputDetails[key]}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>

      <div>
        <label htmlFor="niif-special-instructions" className={LABEL}>
          {t.instructionsLabel} <Hint>{c.optional}</Hint>
        </label>
        <textarea
          id="niif-special-instructions"
          value={values.specialInstructions ?? ''}
          onChange={(e) => updateField('specialInstructions', e.target.value)}
          placeholder={t.instructionsPlaceholder}
          rows={3}
          className={TEXTAREA}
        />
      </div>
    </div>
  );

  const steps: WizardStep[] = [
    {
      id: 'upload',
      label: c.stepDocument,
      isValid: extractionState.status === 'done' || skippedUpload || keepsBalance,
      component: (
        <IntakeUploadStep
          extraction={extraction}
          subtitle={t.uploadSubtitle}
          sublabel={t.uploadTypes}
          found={found}
          total={TRACKED_FIELDS.length}
          c={c}
          onSkip={handleSkipUpload}
          keptNote={keepsBalance ? t.keptBalance : null}
          accept=".csv,.xlsx,.xls,.pdf,.docx"
        />
      ),
    },
    {
      id: 'review',
      label: c.stepDetails,
      // La misma lista del aviso: si falta algo, incluido el balance, no se avanza.
      isValid: missingRequired.length === 0,
      component: stepData,
    },
    {
      id: 'config',
      label: preview.deliverablesTitle,
      isValid: Object.values(values.outputOptions).some(Boolean),
      component: stepOutputs,
    },
    {
      id: 'preview',
      label: c.stepPreview,
      isValid: true,
      component: (
        <div className="space-y-6">
          <IntakePreview caseType="niif_report" data={values} />
          {!sinBase && (
            <HechosEmpresaConfirm
              fiscalPeriod={values.fiscalPeriod}
              excludedIds={excludedFactIds}
              onToggle={(id) =>
                setExcludedFactIds((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                )
              }
              language={language}
            />
          )}
        </div>
      ),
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
