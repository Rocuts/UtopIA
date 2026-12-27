// ---------------------------------------------------------------------------
// Financial Orchestrator — sequential pipeline coordinator
// ---------------------------------------------------------------------------
// Pipeline: Raw Data -> Preprocess -> Agent 1 (NIIF) -> Agent 2 (Strategy) -> Agent 3 (Governance) -> Consolidation -> Validate
// ---------------------------------------------------------------------------

import { runNiifAnalyst } from './agents/niif-analyst';
import { buildNiifAncora, ancoraOrNull } from './ancora/build-ancora';
import type { NiifAncora } from './ancora/types';
import { buildFiscalSnapshot } from './escudo-survival/fiscal-anchor/snapshot';
import { runStrategyDirector } from './agents/strategy-director';
import { actaArithmeticSeal, runGovernanceSpecialist } from './agents/governance-specialist';
import {
  extractCompanyMetadata,
  preprocessTrialBalance,
  type ExtractedCompanyMetadata,
  type PreprocessedBalance,
  type PeriodSnapshot,
  type EquityBreakdown,
} from '@/lib/preprocessing/trial-balance';
import { deriveReportMode, type ReportMode } from '@/lib/preprocessing/v8-helpers';
import {
  extractUploadDataSection,
  looksLikeTabularTrialBalance,
  parseUploadedTrialBalanceText,
  TrialBalanceIngestError,
} from '@/lib/preprocessing/raw-data';
import {
  auditReportEmittable,
  checkComparativosImpracticablesDeclaration,
  checkDeterministicCashFlowV3,
  type AuditReportEmittableResult,
  type AuditCompanyContext,
} from '@/lib/pillars/audit-report-emittable';
import { validateConsolidatedReport, type ControlTotalsInput } from './validators/report-validator';
import { buildConsolidatedReportMarkdown } from './consolidated-markdown';
import {
  validateNiifReportJson,
  type NiifJsonValidatorOptions,
} from './validators/niif-json-validator';
import { moneyCopEquals, parseMoneyCop, formatCopFromCents } from './contracts/money';
import {
  buildComparativeStatementsBasis,
  buildDeterministicCashFlow,
  buildLedgerLeaves,
  checkCashFlowInvariants,
  deterministicCuratorFlags,
  formatCashFlowViolations,
  type ComparativeStatementsBasis,
  type ComparativeStatementsSource,
} from './contracts/deterministic-breakdown';
import {
  normalizeNiifStatementLabels,
  resolvePeriodoTipos,
} from '@/lib/export/statement-presentation';
import {
  reconcileActaArithmetic,
  describeActaQualifications,
} from './contracts/base';
import { buildActaExpectedArithmetic } from './prompts/governance-specialist.prompt';
import { normalizeTipoSocietarioParaGate, regimenTributarioParaGate } from './split-consolidation';
import { ANCHOR_LABELS, buildPeriodAnchors, moneyCopToken } from './contracts/anchors';
import { mesesDelPeriodo, periodosDeIgualDuracion } from '@/lib/preprocessing/periodo-meses';
import {
  fillComparativeBreakdownFromSnapshot,
  buildQualificationSeal,
} from './agents/reconcile-anchors';
import { toNiifAnalysisResult } from './agents/renderer';
import {
  buildStrategyQualificationSeal,
  buildStrategyVerificationNote,
  reconcileStrategyAnchors,
  strategyAnchorSources,
  type QualifiedStrategicAnalysisResult,
  type StrategyAnchorSources,
  type StrategyQualifications,
} from './validators/strategy-anchors';
import {
  buildNiifNarrativeSeal,
  checkGovernanceNarrative,
  checkNiifNarrative,
  narrativeSourcesFromPreprocessed,
  sealGovernanceNarrative,
} from './validators/narrative-anchors';
import type { NiifReportJson } from './contracts/niif-report';

/** Serializa centavos a MoneyCop, o `undefined` si el ancla no existe. */
function centsOrUndefined(cents: bigint | undefined): string | undefined {
  return typeof cents === 'bigint' ? cents.toString(10) : undefined;
}
import {
  classifyError,
  isAccountingValidationError,
  formatErrorAsUserNote,
} from './prompts/resilience-section0';
import { pullTrialBalanceForPeriod } from '@/lib/erp/pipeline';
import type { PeriodSpec } from '@/lib/erp/adapter';
import type { ERPServiceConnection } from '@/lib/erp/service';
import type {
  FinancialReportRequest,
  FinancialReport,
  FinancialProgressEvent,
  NiifAnalysisResult,
  StrategicAnalysisResult,
  GovernanceResult,
  CompanyInfo,
  FiscalSnapshot,
} from './types';
import type {
  AdjustmentLedger,
  ProvisionalFlag,
} from '@/lib/agents/repair/types';
import { applyAdjustments, revalidate } from '@/lib/agents/repair/adjustments';
import { unknownAdjustmentPeriodReasons } from '@/lib/reports/adjustment-ledger';
import { leerDirectivasIngesta } from '@/lib/upload/ingest-directives';
import { getHechosEmpresaBlock } from '@/lib/facts/report-facts';
import { computeEbitda } from '@/lib/pillars/ebitda';
import type { KpiNdMotivos } from '@/lib/preprocessing/trial-balance';
import type { MacroSnapshot } from './valuation/macro-context';
import { getMacroSnapshotForPrompts } from '@/lib/macro/prompt-snapshot';

export interface OrchestrateFinancialOptions {
  onProgress?: (event: FinancialProgressEvent) => void;
  /**
   * Cancela la generación de las fases NIIF, Estrategia y Gobierno (cliente
   * desconectado). Su resultado sólo viaja en la respuesta: sin quien la reciba,
   * seguir sólo gasta.
   */
  signal?: AbortSignal;
  /**
   * Override del usuario: cuando `active === true`, la validacion post-render
   * NO lanza si falla — el reporte se devuelve con un watermark BORRADOR y se
   * emite un `event: warning` con la lista de errores. Lo activa el repair
   * chat ("El Doctor de Datos") cuando el usuario insiste en generar el
   * reporte a pesar del fallo. No levanta el gate de Stage 0
   * (`prepareFinancialContext` lanza igual con un balance descuadrado); en el
   * camino partido lo aplica /consolidate (pipeline-flujo-21).
   */
  provisional?: ProvisionalFlag;
  /**
   * Resultado del preprocesador (si el caller ya lo corrio, p.ej. /api/upload
   * o /api/financial-report). Si se omite, el orchestrator corre el preprocess
   * internamente (es idempotente). Usamos `unknown` porque Agente A3 esta
   * extendiendo el shape y no queremos acoplarnos rigido aqui.
   */
  preprocessed?: unknown;
  /**
   * Conexiones ERP disponibles para auto-pull de `rawData` cuando el caller
   * no provee el CSV manualmente. Se combina con `period` para llamar a
   * `pullTrialBalanceForPeriod` antes del preprocess.
   */
  erpConnections?: ERPServiceConnection[];
  /** Periodo fiscal a extraer del ERP cuando se dispara auto-pull. */
  period?: PeriodSpec;
  /**
   * Phase 2 (Doctor de Datos): ledger de ajustes confirmados por el usuario en
   * el repair chat. Solo entradas con `status === 'applied'` se honran.
   *
   * Flujo: el orchestrator corre el preprocesador como siempre y, antes del
   * Stage 0.5 (gate), reescribe el `preprocessed` aplicando los ajustes via
   * `applyAdjustments()`. Asi la validacion y los Agentes 1/2/3 ven el balance
   * ya parchado, y el reporte refleja exactamente lo que el usuario aprobo en
   * el chat.
   */
  adjustmentLedger?: AdjustmentLedger;
  /** Workspace del solicitante (cookie, resuelto en la route) — para leer hechos narrativos (Ola 2). */
  workspaceId?: string;
  /** IDs de hechos a excluir SÓLO en esta corrida (confirmación pre-reporte). No muta la DB. */
  excludedFactIds?: string[] | null;
}

// ---------------------------------------------------------------------------
// Helpers de extraccion defensiva — Agente A3 esta ampliando el shape del
// preprocesador. Leemos con optional chaining y caemos al shape legado.
// ---------------------------------------------------------------------------

/**
 * Acceso defensivo al PeriodSnapshot del periodo actual (`primary`).
 * Retorna null si la forma no matchea (consumer pre-T1 o preprocesado vacio).
 */
function getPrimarySnapshot(preprocessed: unknown): PeriodSnapshot | null {
  if (!preprocessed || typeof preprocessed !== 'object') return null;
  const pp = preprocessed as { primary?: PeriodSnapshot };
  return pp.primary && typeof pp.primary === 'object' ? pp.primary : null;
}

/**
 * Acceso defensivo al PeriodSnapshot del periodo comparativo. Puede ser null
 * legitimamente (single-period). Retorna null tambien si la forma no matchea.
 */
function getComparativeSnapshot(preprocessed: unknown): PeriodSnapshot | null {
  if (!preprocessed || typeof preprocessed !== 'object') return null;
  const pp = preprocessed as { comparative?: PeriodSnapshot | null };
  return pp.comparative && typeof pp.comparative === 'object' ? pp.comparative : null;
}

function deriveControlTotalsFromSnapshot(
  snap: PeriodSnapshot | null,
): ControlTotalsInput | undefined {
  if (!snap) return undefined;
  if (snap.controlTotals) return snap.controlTotals;
  if (snap.summary) {
    return {
      activo: snap.summary.totalAssets,
      pasivo: snap.summary.totalLiabilities,
      patrimonio: snap.summary.totalEquity,
      ingresos: snap.summary.totalRevenue,
      gastos: snap.summary.totalExpenses,
      utilidadNeta: snap.summary.netIncome,
    };
  }
  return undefined;
}

/** Totales del periodo actual (primary). Usado por validator y guardas. */
function deriveControlTotals(preprocessed: unknown): ControlTotalsInput | undefined {
  return deriveControlTotalsFromSnapshot(getPrimarySnapshot(preprocessed));
}

/**
 * Construye las anclas del periodo comparativo para `validateNiifReportJson`
 * (E9 cross-check).
 *
 * Auditoría 2026-08 (superficie 5): `grossProfit` y `operatingProfit` estaban
 * declarados en el contrato del validador y E9 tenía el cruce YA ESCRITO, pero
 * esta función nunca poblaba esas dos claves — un `crossCheck` muerto por falta
 * de dato. Desde la ola 1 el preprocesador sí permite derivarlos al centavo
 * (`buildPeriodAnchors` los expone como `utilidadBruta` / `ebit`), así que el
 * cruce revive sin tocar E9.
 */
function buildComparativeAnchorsForValidator(
  snap: PeriodSnapshot | null,
):
  | {
      totalAssets?: string;
      totalLiabilities?: string;
      totalEquity?: string;
      grossProfit?: string;
      operatingProfit?: string;
      netIncome?: string;
    }
  | undefined {
  const anchors = buildPeriodAnchors(snap ?? undefined);
  if (!anchors) return undefined;
  const c = anchors.cents;
  return {
    totalAssets: centsOrUndefined(c.activo),
    totalLiabilities: centsOrUndefined(c.pasivo),
    totalEquity: centsOrUndefined(c.patrimonio),
    grossProfit: centsOrUndefined(c.utilidadBruta),
    operatingProfit: centsOrUndefined(c.ebit),
    netIncome: centsOrUndefined(c.utilidadNeta),
  };
}

/**
 * Sella el informe como "REPORTE CON SALVEDADES" y lo saca del canal de
 * descarga.
 *
 * Es el único mecanismo del sistema que el cliente no puede pasar por alto:
 * `reconciliation.clean === false` hace que el botón de exportar no se ofrezca
 * (`PipelineWorkspace.tsx`) y el sello viaja en el CUERPO del entregable, así
 * que llega al informe consolidado, al HTML y al PDF sin que ninguna superficie
 * tenga que acordarse de consultar un flag. Los eventos SSE `warning` no
 * sirven: la auditoría integral verificó que el navegador no registra handler
 * para ese canal.
 */
/**
 * Veredicto `clean: false` que CONSERVA lo que ya traía la reconciliación del
 * analista: discrepancias del EFE contra el determinista y pases degradados
 * (niif-contrato-02, pipeline-flujo-15). Reconstruirlo campo a campo las
 * borraba del artefacto en cuanto otro gate sellaba el informe.
 */
function markReconciliationQualified(
  previous: NiifAnalysisResult['reconciliation'],
): NonNullable<NiifAnalysisResult['reconciliation']> {
  return {
    ...previous,
    deviations: previous?.deviations ?? [],
    lineGaps: previous?.lineGaps ?? [],
    repairAttempted: previous?.repairAttempted ?? false,
    clean: false,
  };
}

export function sellarConSalvedades(
  niif: NiifAnalysisResult,
  motivos: string[],
  language: 'es' | 'en',
): void {
  niif.reconciliation = markReconciliationQualified(niif.reconciliation);
  const seal = [
    language === 'es'
      ? '> ## REPORTE CON SALVEDADES — INTEGRIDAD ARITMÉTICA'
      : '> ## REPORT WITH QUALIFICATIONS — ARITHMETIC INTEGRITY',
    '>',
    language === 'es'
      ? '> Los estados financieros no superaron los invariantes deterministas. ' +
        'Este informe NO es firmable tal como está. Salvedades:'
      : '> The financial statements failed the deterministic invariants. ' +
        'This report is NOT signable as issued. Qualifications:',
    '>',
    ...motivos.map((m) => `> - ${m}`),
    '',
  ].join('\n');
  niif.fullContent = `${seal}\n${niif.fullContent}`;
  niif.balanceSheet = `${seal}\n${niif.balanceSheet}`;
}

/**
 * Âncora y snapshot fiscal deterministas de un informe, desde el balance
 * preprocesado y la empresa. La usan `prepareFinancialContext` (de ahí salen
 * los de /niif y /consolidate) y /export sin referencia (I5-4), que ya no
 * reenvía los que trae el cuerpo.
 *
 *   - Âncora: `buildNiifAncora` nunca lanza; sin preprocesado devuelve el
 *     sentinela "empty" (el llamador lo filtra con `ancoraOrNull`).
 *   - Snapshot fiscal (Capa 5 El Escudo): sólo con un balance bien formado;
 *     `buildFiscalSnapshot` devuelve `undefined` ante fallo. El NIT del archivo
 *     sale del `rawData` cuando lo hay.
 */
export function deriveReportSidecars(input: {
  preprocessed: PreprocessedBalance | undefined;
  company: CompanyInfo;
  rawData?: string | null;
  hoy?: Date;
}): { ancora: NiifAncora; fiscalSnapshot: FiscalSnapshot | undefined } {
  const { preprocessed, company } = input;
  const ancora: NiifAncora = buildNiifAncora(preprocessed, company);
  let fiscalSnapshot: FiscalSnapshot | undefined;
  if (preprocessed) {
    const nitFromFile = input.rawData ? extractCompanyMetadata(input.rawData).nitFromFile : null;
    fiscalSnapshot = buildFiscalSnapshot({
      preprocessed,
      company: { name: company.name, nit: company.nit, sector: company.sector },
      hoy: input.hoy ?? new Date(),
      nitFromFile,
    });
  }
  return { ancora, fiscalSnapshot };
}

/**
 * Sella la Parte I por cifras citadas en las notas de los estados o en las
 * notas técnicas que contradicen los estados o el balance (I5-3,
 * `checkNiifNarrative`). Mismo canal que `sellarConSalvedades`: reconciliación
 * en `clean: false` y sello en la portada. Lo usan `runNiifPhase` y el
 * re-render del servidor (src/lib/reports/part-markdown.ts).
 */
export function sellarProsaNiif(
  niif: NiifAnalysisResult,
  motivos: string[],
  language: 'es' | 'en',
): void {
  niif.reconciliation = markReconciliationQualified(niif.reconciliation);
  const seal = buildNiifNarrativeSeal(motivos, language);
  niif.fullContent = `${seal}\n${niif.fullContent}`;
  niif.balanceSheet = `${seal}\n${niif.balanceSheet}`;
}

// ---------------------------------------------------------------------------
// Periodo del informe — una sola fuente determinista (pipeline-flujo-17)
// ---------------------------------------------------------------------------

/** Año `YYYY` contenido en una etiqueta de periodo, o `null` si no trae año. */
export function fiscalYearOf(period: string | null | undefined): string | null {
  const m = /(?:^|\D)(\d{4})(?:\D|$)/.exec(period ?? '');
  return m ? m[1] : null;
}

/**
 * Fija `company` del JSON NIIF desde fuentes deterministas: el periodo del
 * balance preprocesado (o, sin él, el del intake) y la identidad del intake.
 *
 * El LLM emitía `fiscalPeriod`/`comparativePeriod` libremente y E9 sólo cruzaba
 * el comparativo si el propio LLM declaraba uno: un comparativo inventado o un
 * año equivocado pasaban sin error y llegaban a los rótulos del Excel. Sin
 * preprocesado no hay comparativo verificado: se toma el del intake (o null).
 */
export function alignReportCompanyPeriods(
  json: NiifReportJson,
  company: CompanyInfo,
  pp: PreprocessedBalance | undefined,
): { json: NiifReportJson; changed: string[] } {
  const current = json.company;
  const fiscalPeriod =
    (pp ? fiscalYearOf(pp.primary?.period) : null) ??
    fiscalYearOf(company.fiscalPeriod) ??
    current.fiscalPeriod;
  // Comparativo impracticable (§3.14/§10.21): el prompt pide amountComparative
  // null en todas las líneas y `deriveReportMode` lo trata como LINEA_BASE; no
  // se rotula una columna comparativa que no se presenta.
  const comparativePeriod = pp
    ? pp.comparative && pp.comparativos_impracticables !== true
      ? fiscalYearOf(pp.comparative.period)
      : null
    : fiscalYearOf(company.comparativePeriod);
  const name = company.name?.trim() ? company.name : current.name;
  const nit = company.nit?.trim() ? company.nit : current.nit;

  const changed: string[] = [];
  if (fiscalPeriod !== current.fiscalPeriod) {
    changed.push(`periodo ${current.fiscalPeriod} → ${fiscalPeriod}`);
  }
  if (comparativePeriod !== current.comparativePeriod) {
    changed.push(
      `comparativo ${current.comparativePeriod ?? 'ninguno'} → ${comparativePeriod ?? 'ninguno'}`,
    );
  }
  if (name !== current.name) changed.push('razón social');
  if (nit !== current.nit) changed.push('NIT');
  if (changed.length === 0) return { json, changed };
  return {
    json: { ...json, company: { ...current, fiscalPeriod, comparativePeriod, name, nit } },
    changed,
  };
}

/**
 * Bloqueante cuando el periodo declarado en el intake no es el del balance.
 * Con balance 2024 e intake 2025 los totales decían "Periodo actual (2024)" y
 * la portada "2025": el informe firmaba un año con las cifras de otro.
 */
export function periodMismatchMessage(
  company: CompanyInfo,
  pp: PreprocessedBalance | undefined,
  language: 'es' | 'en',
): string | null {
  const balanceYear = pp ? fiscalYearOf(pp.primary?.period) : null;
  const intakeYear = fiscalYearOf(company.fiscalPeriod);
  if (!balanceYear || !intakeYear || balanceYear === intakeYear) return null;
  return language === 'es'
    ? `Periodo: el formulario declara el ejercicio ${intakeYear}, pero el balance de prueba corresponde a ${balanceYear}. ` +
        `El informe se presenta con las cifras y el periodo del balance (${balanceYear}); confirme el periodo antes de emitir.`
    : `Period: the intake declares fiscal year ${intakeYear}, but the trial balance is for ${balanceYear}. ` +
        `The report uses the trial-balance figures and period (${balanceYear}); confirm the period before issuing.`;
}

/**
 * Todas las anclas que el validador JSON puede cruzar, en un solo sitio.
 *
 * Existe como función exportada —y no inline en `runNiifPhase`— por la razón
 * que la auditoría integral nombró como causa raíz de los números malos: la
 * duplicación sin sincronizar. Cualquier medición, test o endpoint que quiera
 * saber "qué cruza hoy el validador" llama a esto y obtiene exactamente lo que
 * corre en producción, no una copia que envejece aparte.
 */
export function buildNiifValidatorOptions(preprocessed: unknown): NiifJsonValidatorOptions {
  const primarySnap = getPrimarySnapshot(preprocessed);
  const comparativeSnap = getComparativeSnapshot(preprocessed);
  const primaryAnchors = buildPeriodAnchors(primarySnap ?? undefined);
  const c = primaryAnchors?.cents;
  // ingesta-09: un comparativo de saldos de apertura no tiene P&G del periodo
  // anterior; E9 no exige ni cruza sus totales de resultados (N/D).
  const comparativeIsOpening = comparativeSnap?.saldosDeApertura === true;
  const comparativeAnchors = buildComparativeAnchorsForValidator(comparativeSnap);

  return {
    bindingComparativeTotalsCents:
      comparativeAnchors && comparativeIsOpening
        ? {
            totalAssets: comparativeAnchors.totalAssets,
            totalLiabilities: comparativeAnchors.totalLiabilities,
            totalEquity: comparativeAnchors.totalEquity,
          }
        : comparativeAnchors,
    comparativeIsOpening,
    // E21/E24 (auditoría 2026-09-24, e2e-niif-02/05/06/08): las hojas del
    // balance de prueba de cada periodo, para anclar renglón a renglón el ESF,
    // el ERI y las columnas del ECP. Sin snapshot no hay libro que cruzar.
    ledgers:
      primarySnap && Array.isArray(primarySnap.classes)
        ? {
            primary: buildLedgerLeaves(primarySnap),
            comparative:
              comparativeSnap && Array.isArray(comparativeSnap.classes)
                ? buildLedgerLeaves(comparativeSnap)
                : null,
          }
        : undefined,
    // E14 — anclas del periodo PRIMARIO. Hasta la auditoría 2026-08 sólo se
    // cruzaba el comparativo: del año que el cliente firma, el único control
    // era E1 (coherencia interna del balance consigo mismo). Con las anclas
    // primarias, un total inventado deja de pasar aunque cuadre.
    bindingPrimaryTotalsCents: c
      ? {
          totalAssets: centsOrUndefined(c.activo),
          totalLiabilities: centsOrUndefined(c.pasivo),
          totalEquity: centsOrUndefined(c.patrimonio),
          netIncome: centsOrUndefined(c.utilidadNeta),
          grossProfit: centsOrUndefined(c.utilidadBruta),
          operatingProfit: centsOrUndefined(c.ebit),
          utilidadAntesImpuestos: centsOrUndefined(c.utilidadAntesImpuestos),
          impuestoCausado: centsOrUndefined(c.impuestoCausado),
        }
      : undefined,
    // E3 — el efectivo de cierre del EFE contra el PUC 11 del periodo que se
    // firma. El call-site anterior derivaba esta cifra del COMPARATIVO y luego
    // la descartaba con un `void`: el cruce existía en el validador y no corría.
    cashAccountPuc11Cents: centsOrUndefined(c?.efectivoCuenta11),
    // E8 — anti-duplicación del Grupo 53. Medido por la auditoría: pasando este
    // total, E8 detecta una duplicación de $16.122.033,37; el call-site de
    // producción no lo pasaba.
    totalExpensesClass5Cents: centsOrUndefined(c?.gastosClase5),
    presentationV3: primarySnap?.curator?.presentationV3,
    // E18 — el EFE emitido contra el EFE determinista de los dos cortes
    // (niif-contrato-02). Sólo corría dentro del analista; con él aquí lo
    // evalúan también runNiifPhase, /export y /html. Sin comparativo no hay
    // saldo de apertura y el EFE no es calculable (NIC 7 ¶1).
    deterministicCashFlow:
      primarySnap && comparativeSnap
        ? buildDeterministicCashFlow(primarySnap, comparativeSnap)
        : null,
    // Comparativos del EFE y del ECP (auditoría 2026-09-24, pendiente #3):
    // la columna comparativa del EFE y las filas del ECP del periodo
    // comparativo se cruzan contra el cálculo desde el corte anterior al
    // comparativo; sin ese corte no se presentan (nota que lo pide, NIIF PYMES
    // 3.14) y presentarlas es error.
    comparativeStatements: primarySnap
      ? buildComparativeStatementsBasis(preprocessed as ComparativeStatementsSource)
      : undefined,
    // E26 (niif-contrato-23): curatorFlags son hechos del Curator.
    curatorFlags: primarySnap ? deterministicCuratorFlags(primarySnap) : undefined,
  };
}

function deriveEquityBreakdownFromSnapshot(
  snap: PeriodSnapshot | null,
): EquityBreakdown | undefined {
  if (!snap) return undefined;
  return snap.equityBreakdown;
}

function deriveDiscrepanciesFromSnapshot(snap: PeriodSnapshot | null): string[] {
  if (!snap || !Array.isArray(snap.discrepancies)) return [];
  const out: string[] = [];
  for (const d of snap.discrepancies) {
    if (typeof d === 'string') {
      out.push(d);
    } else if (d && typeof d === 'object') {
      const asObj = d as { description?: string; location?: string };
      if (asObj.description) {
        out.push(asObj.location ? `${asObj.location}: ${asObj.description}` : asObj.description);
      }
    }
  }
  return out;
}

/**
 * Extrae el `ValidationResult` consolidado del preprocesador. Multiperiodo:
 * unifica las validaciones de TODOS los PeriodSnapshots — si CUALQUIER periodo
 * tiene blocking=true, el conjunto bloquea, y los reasons/suggestedAccounts se
 * concatenan con prefijo de periodo para que el usuario sepa donde corregir.
 *
 * Exportada (I5-7): el Escudo (`motivosBloqueoBalance`, balance-ingesta.ts)
 * aplica la MISMA política que el gate de /niif en vez de una copia.
 */
export function deriveValidation(preprocessed: unknown): {
  blocking: boolean;
  reasons: string[];
  suggestedAccounts: string[];
  adjustments: string[];
  /**
   * Subconjunto de `reasons` que ni el Bridge de Cuadratura ni la
   * re-validación del Doctor de Datos pueden levantar: integridad de los
   * datos leídos (`validation.integrityReasons`) y bloqueos escritos por el
   * curator después de R8 (`validation.curatorBlockingReasons`: CUR-R8,
   * CUR-R5, CUR-R12). Con prefijo de periodo, igual que `reasons`.
   */
  persistentReasons: string[];
} {
  const empty = {
    blocking: false,
    reasons: [],
    suggestedAccounts: [],
    adjustments: [],
    persistentReasons: [],
  };
  if (!preprocessed || typeof preprocessed !== 'object') return empty;
  const pp = preprocessed as { periods?: PeriodSnapshot[] };
  const snapshots = Array.isArray(pp.periods) ? pp.periods : [];
  if (snapshots.length === 0) return empty;

  const asStringArray = (arr: unknown): string[] =>
    Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];

  let blocking = false;
  const reasons: string[] = [];
  const suggestedAccounts: string[] = [];
  const adjustments: string[] = [];
  const persistentReasons: string[] = [];

  for (const snap of snapshots) {
    const v = snap.validation;
    if (!v) continue;
    const tag = `[${snap.period}] `;

    // Motivos que ningún cierre virtual resuelve (auditoría 2026-09):
    //   - `integrityReasons` (WP02, niif-preproceso-05): importes ilegibles,
    //     columnas de saldo ambiguas, filas desplazadas, códigos no PUC.
    //   - `curatorBlockingReasons` (WP03): residual que el traslado del
    //     resultado no explica (CUR-R8), desglose del patrimonio ≠ clase 3
    //     (CUR-R5), P&G posiblemente acumulado (CUR-R12).
    // El Bridge sólo puede degradar las razones pre-R8 que el traslado del
    // resultado sí explica; éstas siempre bloquean y se conservan en `reasons`.
    const persistent = Array.from(
      new Set([
        ...asStringArray(v.integrityReasons),
        ...asStringArray(v.curatorBlockingReasons),
      ]),
    );
    const persistentSet = new Set(persistent);
    const snapReasons = asStringArray(v.reasons);
    // Defensivo: un motivo persistente que no figure en `reasons` también
    // debe verse en el 422.
    const allReasons = [...snapReasons, ...persistent.filter((r) => !snapReasons.includes(r))];
    for (const r of persistent) persistentReasons.push(`${tag}${r}`);

    // ── BRIDGE DE CUADRATURA ────────────────────────────────────────────
    // El flag `validation.blocking` se setea en `buildSnapshotForPeriod`
    // ANTES de que el Curator (R8 Cierre Virtual) corra. Después de R8,
    // la ecuación contable puede haber sido absorbida por la utilidad del
    // periodo (cuenta virtual 3605VC + ajuste residual 3710VC). Si el
    // modelo de datos transformado YA cuadra al centavo, el blocking
    // pre-R8 queda obsoleto y debemos levantarlo automáticamente —
    // de lo contrario, balances perfectamente cuadrables (con utilidad
    // sin trasladar) son rechazados injustamente por el agente de Auditoría.
    //
    // Política:
    //   - Si snap.summary.equationBalanced === true Y existe
    //     snap.virtualCloseAdjustment (R8 actuó) Y el ajuste de centavos
    //     es INMATERIAL (≤1% del activo) → ignorar blocking.
    //     Reasons originales pasan a `adjustments` (informativos).
    //   - Si la ecuación POST-Curator sigue descuadrando → blocking real,
    //     mantener comportamiento original.
    //   - Si R8 absorbió un residual MATERIAL (>1% activo) en 3710VC, el
    //     bridge NO se activa: el descuadre puede ser un error de captura
    //     enmascarado y debe revisarse manualmente (FIX audit B3).
    //   - Aun con el bridge activo, los motivos persistentes (integridad y
    //     bloqueos post-R8 del curator, ver arriba) mantienen blocking=true y
    //     se publican en `reasons`, nunca en `adjustments`.
    const equationBalancedPostCurator =
      snap.summary?.equationBalanced === true;
    const r8Applied = snap.virtualCloseAdjustment !== undefined;
    const centsAdjustment = Math.abs(
      snap.virtualCloseAdjustment?.centsAdjustment ?? 0,
    );
    const activoTotal = Math.abs(snap.controlTotals?.activo ?? 0);
    const materialThreshold = Math.max(activoTotal * 0.01, 1_000_000);
    const adjustmentIsImmaterial = centsAdjustment <= materialThreshold;
    const bridgeActive =
      equationBalancedPostCurator && r8Applied && adjustmentIsImmaterial;

    if ((v.blocking && !bridgeActive) || persistent.length > 0) {
      blocking = true;
    }

    if (bridgeActive && v.blocking) {
      // Bridge de Cuadratura activo: las razones pre-R8 que el traslado del
      // resultado explica son informativas, no bloqueantes. Las persistentes
      // (integridad / curator post-R8) siguen bloqueando.
      const soft = allReasons.filter((r) => !persistentSet.has(r));
      if (soft.length > 0) {
        const monto = snap.virtualCloseAdjustment?.dynamicNetIncome ?? 0;
        adjustments.push(
          `${tag}Bridge de Cuadratura aplicado: utilidad transitoria de ` +
            `$${monto.toLocaleString('es-CO', { maximumFractionDigits: 0 })} ` +
            `trasladada a Patrimonio (cuenta virtual 3605VC). Ecuación post-R8 cuadra al centavo.`,
        );
      }
      for (const r of allReasons) {
        if (persistentSet.has(r)) reasons.push(`${tag}${r}`);
        else adjustments.push(`${tag}[informativo, no-bloqueante] ${r}`);
      }
    } else {
      for (const r of allReasons) reasons.push(`${tag}${r}`);
    }

    // suggestedAccounts solo se reportan si el bloqueo es real.
    if (!bridgeActive || v.blocking === false || persistent.length > 0) {
      for (const a of asStringArray(v.suggestedAccounts)) suggestedAccounts.push(a);
    }
    for (const adj of asStringArray(v.adjustments)) adjustments.push(`${tag}${adj}`);
  }

  return {
    blocking,
    reasons,
    suggestedAccounts: Array.from(new Set(suggestedAccounts)),
    adjustments,
    persistentReasons,
  };
}

/**
 * Type-guard defensivo: verifica que `preprocessed` parezca un PreprocessedBalance
 * suficientemente bien formado para alimentar `applyAdjustments`. El nuevo
 * contrato exige `periods[]` no vacio y un `primary` referenciable.
 */
function isPreprocessedBalance(pp: unknown): pp is PreprocessedBalance {
  if (!pp || typeof pp !== 'object') return false;
  const candidate = pp as { periods?: unknown; primary?: unknown };
  return (
    Array.isArray(candidate.periods) &&
    candidate.periods.length > 0 &&
    !!candidate.primary &&
    typeof candidate.primary === 'object'
  );
}

/**
 * Error especifico para descuadres del balance que NO deben producir reporte.
 * `/api/financial-report` lo captura y devuelve un 422 con el detalle para que
 * el UI muestre la lista de cuentas a revisar en el archivo original.
 */
export class BalanceValidationError extends Error {
  readonly reasons: string[];
  readonly suggestedAccounts: string[];

  constructor(reasons: string[], suggestedAccounts: string[]) {
    const joined = reasons.join(' ') || 'El balance de prueba no cuadra.';
    super(joined);
    this.name = 'BalanceValidationError';
    this.reasons = reasons;
    this.suggestedAccounts = suggestedAccounts;
  }
}

/** Formatea un monto en COP con separador punto-miles y coma-decimal. */
function fmtCop(n: number | undefined): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 'N/D';
  const abs = Math.abs(n);
  const formatted = abs.toLocaleString('es-CO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return (n < 0 ? '-$' : '$') + formatted;
}

// ---------------------------------------------------------------------------
// Anclas vinculantes — presentación legible + token copiable
// ---------------------------------------------------------------------------
// Auditoría 2026-08 (P0 `anclas-en-pesos-schema-en-centavos`). El bloque
// TOTALES VINCULANTES emitía las cifras SÓLO en pesos con separadores es-CO
// (`$4.196.558.242,90`), mientras el contrato `MoneyCop` del schema exige
// centavos enteros como string (`419655824290`). El modelo tenía que
// des-formatear y multiplicar por cien CADA ancla — es decir, el prompt le
// ordenaba "NO recalcular" precisamente aquello que sólo podía obtener
// recalculando.
//
// Ahora cada ancla sale con las dos representaciones. La legible es para que
// el modelo entienda la magnitud y redacte sobre ella; el token `[MoneyCop: N]`
// es el que debe copiar carácter por carácter al schema.
// ---------------------------------------------------------------------------

/**
 * Construye la línea de un ancla con su token copiable.
 *
 * @param label  Etiqueta legible del ancla.
 * @param pesos  Valor en pesos (para la presentación).
 * @param cents  Centavos exactos. Si no se conoce, se derivan de `pesos`.
 * @param extra  Texto adicional que va DESPUÉS del token (notas, normas).
 */
function anchorLine(
  label: string,
  pesos: number | undefined,
  cents: bigint | undefined,
  extra = '',
): string {
  const legible = fmtCop(pesos);
  if (legible === 'N/D') return `- ${label}: N/D${extra}`;
  const exact =
    typeof cents === 'bigint'
      ? cents
      : pesosToCentsForAnchor(pesos as number);
  return `- ${label}: ${legible} COP ${moneyCopToken(exact)}${extra}`;
}

/** Redondeo al centavo antes de BigInt — mismo contrato que el preprocesador. */
function pesosToCentsForAnchor(value: number): bigint {
  return BigInt(Math.round(value * 100));
}

/** Sub-línea indentada con token copiable (mismos criterios que `anchorLine`). */
function anchorSubLine(
  label: string,
  pesos: number | undefined,
  cents?: bigint,
): string {
  return '  ' + anchorLine(label, pesos, cents);
}

/** Marcador interno: el KPI depende del P&G del periodo (saldos de apertura → N/D). */
const PYG_FLOW = '__pyg_flow__';

/** Motivo de un KPI de resultados en un periodo de saldos de apertura (ingesta-09). */
const MOTIVO_PYG_APERTURA_BLOQUE =
  'N/D — saldos de apertura (columna de saldo inicial/anterior): sin P&G del periodo';

/** Rótulo de las cifras de resultados de un periodo de saldos de apertura. */
const PYG_APERTURA_TAG =
  '[columna de saldo inicial/anterior: NO es P&G comparativo — en la prosa, N/D y sin variaciones]';

/**
 * EBITDA del bloque vinculante con la definición ÚNICA de `pillars/ebitda.ts`
 * (`computeEbitda`: EBIT + D&A 5160/5165/5260/5265/7360/7365), la misma que
 * publica el preprocesador en `controlTotals.ebitda` (ratios-kpis-05). Sin
 * base verificable sale N/D con su motivo; con D&A no identificada se
 * advierte que EBITDA = utilidad operacional.
 */
function renderEbitdaLines(
  snap: PeriodSnapshot,
  published: number | null | undefined,
  motivo: string | undefined,
  pygApertura: boolean,
): string[] {
  const label = 'EBITDA (EBIT + D&A 5160/5165/5260/5265/7360/7365 — definición única del preprocesador)';
  if (pygApertura) {
    return [`- ${label}: ${motivo ?? MOTIVO_PYG_APERTURA_BLOQUE}`];
  }
  const res = computeEbitda(snap);
  const value = published !== undefined ? published : res.ebitda;
  if (value === null || !Number.isFinite(value)) {
    const reason = motivo ?? (res.reason ? `N/D — ${res.reason}` : 'N/D');
    return [`- ${label}: ${reason}`];
  }
  const note = !res.daIdentificada && res.reason ? ` (${res.reason})` : '';
  return [anchorLine(label, value, undefined, note)];
}

/**
 * Renderiza un PeriodSnapshot a lineas Markdown. Helper usado por
 * `buildBindingTotalsBlock` en single-period y multi-period.
 *
 * Exportado SOLO PARA TESTS — el smoke `elite-pulido-diamante-binding.test.ts`
 * verifica que las 4 secciones Curator (R1/R5/R6/R7) salen al bloque vinculante.
 * No es parte de la API publica del modulo.
 */
export function renderSnapshotLines(snap: PeriodSnapshot): string[] {
  const totals = deriveControlTotalsFromSnapshot(snap);
  const equity = deriveEquityBreakdownFromSnapshot(snap);
  const discrepancies = deriveDiscrepanciesFromSnapshot(snap);
  const lines: string[] = [];

  if (!totals) {
    lines.push(`- (Sin totales pre-calculados para ${snap.period})`);
    return lines;
  }

  // Wave 2.F4 — Parte 2.1 VERIFICACIÓN 4: el tipo de período condiciona la
  // ramificación de notas (R8 cierre virtual obligatoria vs explicativa). El
  // LLM debe verlo explícito para citarlo en las notas técnicas.
  if (snap.periodoTipo) {
    lines.push(`- Tipo de período: ${snap.periodoTipo}`);
  }
  // ingesta-09: un periodo leído de la columna de saldo inicial/anterior del
  // archivo tiene ESF de apertura pero NO P&G del periodo. Sus cifras de
  // resultados se rotulan como tales y sus KPIs de resultados salen N/D.
  const pygApertura = snap.saldosDeApertura === true;
  if (pygApertura) {
    lines.push(
      '- Saldos de apertura: este periodo proviene de una columna de saldo inicial/anterior del ' +
        'archivo, no de un cierre. Su estado de situación financiera es el de apertura; NO es un ' +
        'estado de resultados comparativo: las cifras de resultados de este periodo se copian en ' +
        'los campos *Comparative sólo por contrato, en la prosa el P&G comparativo es N/D y no se ' +
        'calculan ni comentan variaciones de resultados.',
    );
  }
  const pygTag = pygApertura ? ` ${PYG_APERTURA_TAG}` : '';
  const cts = (totals as ControlTotalsInput & { cents?: Record<string, bigint> }).cents;
  lines.push(anchorLine('Total Activo', totals.activo, cts?.activo));
  if (typeof totals.activoCorriente === 'number') {
    lines.push(anchorSubLine('Activo Corriente', totals.activoCorriente));
  }
  if (typeof totals.activoNoCorriente === 'number') {
    lines.push(anchorSubLine('Activo No Corriente', totals.activoNoCorriente));
  }
  lines.push(anchorLine('Total Pasivo', totals.pasivo, cts?.pasivo));
  if (typeof totals.pasivoCorriente === 'number') {
    lines.push(anchorSubLine('Pasivo Corriente', totals.pasivoCorriente));
  }
  if (typeof totals.pasivoNoCorriente === 'number') {
    lines.push(anchorSubLine('Pasivo No Corriente', totals.pasivoNoCorriente));
  }
  lines.push(anchorLine('Total Patrimonio', totals.patrimonio, cts?.patrimonio));
  // Ingresos por bloque (W5-2, recalculo-final-01). `totals.ingresos` es la Σ
  // FIRMADA de la clase 4 (4175 incluida con el signo del ERP): el mismo
  // balance daba 550 M o 450 M según la convención de signos cuando el bruto
  // real era 500 M, así que NO se publica. Se publican los ingresos
  // operacionales netos (41 − 4175) y los otros ingresos no operacionales
  // (grupo 42 y demás) por separado — decisión del coordinador 2026-09: el 42
  // va debajo de la utilidad operacional — y el total neto de devoluciones.
  // Restar la 4175 (41 − 4175) y revelar su cifra en su propia línea es un
  // criterio de presentación de UtopIA, no una exigencia normativa: el texto
  // que viaja al LLM no lo atribuye a NIIF 15 §47 (I5-8; spec v10.1, I4-4).
  const totalsForRev = totals as ControlTotalsInput & {
    ingresosNetos?: number;
    totalDevoluciones?: number;
    ingresosOperacionalesNetos?: number;
    otrosIngresosNoOperacionales?: number;
  };
  const opCents = (cts as { ingresosOperacionalesNetos?: bigint } | undefined)?.ingresosOperacionalesNetos;
  const netosCents = (cts as { ingresosNetos?: bigint } | undefined)?.ingresosNetos;
  lines.push(
    anchorLine(
      ANCHOR_LABELS.ingresosOperacionales,
      totalsForRev.ingresosOperacionalesNetos,
      opCents,
      pygTag,
    ),
  );
  lines.push(
    anchorLine(
      ANCHOR_LABELS.otrosIngresos,
      totalsForRev.otrosIngresosNoOperacionales,
      typeof opCents === 'bigint' && typeof netosCents === 'bigint' ? netosCents - opCents : undefined,
      ` [debajo de la utilidad operacional]${pygTag}`,
    ),
  );
  if (
    typeof totalsForRev.ingresosNetos === 'number' &&
    Number.isFinite(totalsForRev.ingresosNetos)
  ) {
    const devs = totalsForRev.totalDevoluciones ?? 0;
    lines.push(
      anchorLine(
        'Total Ingresos Netos (neto de devoluciones 4175)',
        totalsForRev.ingresosNetos,
        cts?.ingresosNetos,
        ` (devoluciones 4175 detectadas: ${fmtCop(devs)} COP; criterio de presentación de UtopIA: ` +
          `ingresos operacionales netos = 41 − 4175, con la 4175 revelada en su propia línea)${pygTag}`,
      ),
    );
  }
  lines.push(anchorLine('Total Gastos', totals.gastos, cts?.gastos, pygTag));
  // Bloque de impuesto vinculante (Bug 2 fix): UAI + impuesto + utilidad neta
  // SIEMPRE explícitos para que el Agente 1 NO confunda el signo del impuesto.
  // Lee desde `controlTotals.cents` (BigInt centavos) si está disponible — es
  // la fuente de mayor precisión que populá el preprocesador. Si por alguna
  // razón no está (tests legacy / consumers viejos), simplemente omitimos
  // las líneas explícitas — el LLM cae al binding heredado vía utilidadNeta.
  // Usamos lookup defensivo porque `totals` aquí es `ControlTotalsInput`
  // (validador) que NO declara `cents`/`utilidadAntesImpuestos`/`impuestoCausado`,
  // pero el dato real viene de `snap.controlTotals` que sí los trae.
  const totalsExt = totals as ControlTotalsInput & {
    cents?: { utilidadAntesImpuestos?: bigint; impuestoCausado?: bigint };
    utilidadAntesImpuestos?: number;
    impuestoCausado?: number;
  };
  let uaiNumber: number | undefined;
  let impuestoNumber: number | undefined;
  if (totalsExt.cents) {
    if (typeof totalsExt.cents.utilidadAntesImpuestos === 'bigint') {
      uaiNumber = Number(totalsExt.cents.utilidadAntesImpuestos) / 100;
    }
    if (typeof totalsExt.cents.impuestoCausado === 'bigint') {
      impuestoNumber = Number(totalsExt.cents.impuestoCausado) / 100;
    }
  }
  // Fallback a campos number-level si por algún motivo cents no estaba poblado.
  if (uaiNumber === undefined && typeof totalsExt.utilidadAntesImpuestos === 'number') {
    uaiNumber = totalsExt.utilidadAntesImpuestos;
  }
  if (impuestoNumber === undefined && typeof totalsExt.impuestoCausado === 'number') {
    impuestoNumber = totalsExt.impuestoCausado;
  }
  if (typeof uaiNumber === 'number' && Number.isFinite(uaiNumber)) {
    lines.push(
      anchorLine(
        'Utilidad Antes de Impuestos (UAI)',
        uaiNumber,
        totalsExt.cents?.utilidadAntesImpuestos,
        pygTag,
      ),
    );
  }
  if (typeof impuestoNumber === 'number' && Number.isFinite(impuestoNumber)) {
    lines.push(
      anchorLine(
        'Impuesto de Renta causado del periodo (clase 54)',
        impuestoNumber,
        totalsExt.cents?.impuestoCausado,
        ' [presentar en P&L precedido de "(-)"; SIEMPRE RESTA de UAI]' + pygTag,
      ),
    );
  }
  lines.push(
    anchorLine('Utilidad Neta (P&L) [= UAI − Impuesto]', totals.utilidadNeta, cts?.utilidadNeta, pygTag),
  );

  // ITEM 2 ORDEN DE CIERRE — Impuesto Renta Neto a Pagar (Curator R16).
  // Cuando hay créditos de renta materiales (retenciones y anticipos de renta
  // 1355/1805, regla única de `@/lib/accounting/renta-credit`) vs bruto en PUC
  // 2404, exponemos el neto al LLM para que lo presente en el Balance debajo
  // de "Impuestos Corrientes" (Pasivo). NIC 12 §71 + NIIF for SMEs §29.29 +
  // Art. 850 E.T. El campo conserva su nombre histórico `anticipoActivo135515`
  // pero ya es la suma de TODOS los créditos de renta, no sólo la 135515.
  const totalsExtTax = totals as ControlTotalsInput & {
    impuestoRentaNeto?: {
      brutoPasivo2404: number;
      anticipoActivo135515: number;
      netoAPagar: number;
      applicable: boolean;
    };
  };
  const irn = totalsExtTax.impuestoRentaNeto;
  if (irn && irn.applicable) {
    lines.push('');
    lines.push('## Impuesto de Renta — Neto a Pagar (Curator R16, NIC 12 §71 + Art. 850 E.T.)');
    lines.push(
      `- Bruto PUC 2404 (Impuesto de Renta por Pagar): ${fmtCop(irn.brutoPasivo2404)} COP.`,
    );
    lines.push(
      `- (−) Retenciones y anticipos de renta (1355/1805, regla única): ${fmtCop(irn.anticipoActivo135515)} COP.`,
    );
    lines.push(
      `- = NETO A PAGAR a la DIAN: ${fmtCop(irn.netoAPagar)} COP. ` +
        `Esta es la cifra VINCULANTE que el Balance debe presentar en Pasivo Corriente — ` +
        `Impuestos. NO uses el bruto. NIC 12 §71 + NIIF for SMEs §29.29 + Art. 850 E.T.`,
    );
  }

  const hasAnyBigFourField =
    typeof totals.efectivoCuenta11 === 'number' ||
    typeof totals.deudoresCuenta13 === 'number' ||
    typeof totals.cuentasPorPagar23 === 'number' ||
    typeof totals.impuestosCuenta24 === 'number' ||
    typeof totals.obligacionesLaborales25 === 'number';
  if (hasAnyBigFourField) {
    lines.push('- Cuentas PUC clave (Big Four — Flujo de Caja Proyectado):');
    if (typeof totals.efectivoCuenta11 === 'number') {
      lines.push(`  - PUC 11 (Efectivo y equivalentes): ${fmtCop(totals.efectivoCuenta11)} COP`);
    }
    if (typeof totals.deudoresCuenta13 === 'number') {
      lines.push(`  - PUC 13 (Deudores comerciales): ${fmtCop(totals.deudoresCuenta13)} COP`);
    }
    if (typeof totals.cuentasPorPagar23 === 'number') {
      lines.push(`  - PUC 23 (Cuentas por pagar): ${fmtCop(totals.cuentasPorPagar23)} COP`);
    }
    if (typeof totals.impuestosCuenta24 === 'number') {
      lines.push(`  - PUC 24 (Impuestos por pagar): ${fmtCop(totals.impuestosCuenta24)} COP`);
    }
    if (typeof totals.obligacionesLaborales25 === 'number') {
      lines.push(`  - PUC 25 (Obligaciones laborales): ${fmtCop(totals.obligacionesLaborales25)} COP`);
    }
  }

  if (equity) {
    const desglose: string[] = [];
    if (typeof equity.capitalAutorizado === 'number')
      desglose.push(`capital autorizado ${fmtCop(equity.capitalAutorizado)}`);
    if (typeof equity.capitalSuscritoPagado === 'number')
      desglose.push(`capital suscrito ${fmtCop(equity.capitalSuscritoPagado)}`);
    if (typeof equity.reservaLegal === 'number')
      desglose.push(`reserva legal ${fmtCop(equity.reservaLegal)}`);
    if (typeof equity.otrasReservas === 'number')
      desglose.push(`otras reservas ${fmtCop(equity.otrasReservas)}`);
    if (typeof equity.utilidadEjercicio === 'number')
      desglose.push(`utilidad del ejercicio ${fmtCop(equity.utilidadEjercicio)}`);
    if (typeof equity.utilidadesAcumuladas === 'number')
      desglose.push(`utilidades acumuladas ${fmtCop(equity.utilidadesAcumuladas)}`);
    if (desglose.length > 0) {
      lines.push(`- Desglose patrimonio: ${desglose.join(', ')}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Wave 2.F4 — 14 KPIs PRE-CALCULADOS (Parte 6 spec v2.0).
  // Fuente única de verdad: estos ratios vienen de `controlTotals` (preprocesador
  // determinístico). Cuando un denominador es 0 o anómalo, el campo es `null`
  // y la línea sale como "ND" para que el LLM NO invente cifras.
  // ---------------------------------------------------------------------------
  const totalsKpi = totals as ControlTotalsInput & {
    margenBruto?: number | null;
    ebitda?: number | null;
    capitalTrabajo?: number;
    cicloConversionEfectivo?: number | null;
    clientesNetos?: number | null;
    clasificacionSupuesta?: string;
    kpiBaseNota?: string;
    kpiNdMotivos?: KpiNdMotivos;
    razonCorriente?: number | null;
    pruebaAcida?: number | null;
    endeudamientoTotal?: number | null;
    apalancamientoFinanciero?: number | null;
    coberturaIntereses?: number | null;
    margenOperativo?: number | null;
    margenNeto?: number | null;
    roe?: number | null;
    roa?: number | null;
    rotacionActivos?: number | null;
    diasCartera?: number | null;
    diasInventario?: number | null;
    diasProveedores?: number | null;
    ingresosNetos?: number;
    costoVentas6?: number;
    costoProduccion7?: number;
  };

  const hasAnyKpi =
    totalsKpi.razonCorriente !== undefined ||
    totalsKpi.pruebaAcida !== undefined ||
    totalsKpi.endeudamientoTotal !== undefined ||
    totalsKpi.apalancamientoFinanciero !== undefined ||
    totalsKpi.coberturaIntereses !== undefined ||
    totalsKpi.margenOperativo !== undefined ||
    totalsKpi.margenNeto !== undefined ||
    totalsKpi.roe !== undefined ||
    totalsKpi.roa !== undefined ||
    totalsKpi.rotacionActivos !== undefined;

  if (hasAnyKpi) {
    const fmtRatio = (n: number | null | undefined, suffix: string = ''): string => {
      if (n === null || n === undefined || !Number.isFinite(n)) return 'ND';
      const formatted = n.toLocaleString('es-CO', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      return `${formatted}${suffix}`;
    };
    const fmtPct = (n: number | null | undefined): string => {
      if (n === null || n === undefined || !Number.isFinite(n)) return 'ND';
      return `${n.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
    };
    const fmtDays = (n: number | null | undefined, ndReason?: string): string => {
      if (n === null || n === undefined || !Number.isFinite(n))
        return ndReason ? `ND (${ndReason})` : 'ND';
      const rounded = Math.round(n);
      return `${rounded} días`;
    };

    // Motivo de cada N/D (ratios-kpis-24): el preprocesador publica la causa en
    // `kpiNdMotivos` (patrimonio ≤ 0, sin clientes 1305/1310, costos
    // anómalos, periodo no anualizable, saldos de apertura…). Para snapshots
    // sin ese campo se conservan las causas locales históricas.
    const ingNetos = totalsKpi.ingresosNetos ?? 0;
    const costoTotal = (totalsKpi.costoVentas6 ?? 0) + (totalsKpi.costoProduccion7 ?? 0);
    const costsAnomalous =
      ingNetos > 0 && Math.abs(costoTotal) < ingNetos * 0.01;
    const costsND = costsAnomalous ? 'base costos insuficiente' : undefined;
    const revenueND = ingNetos === 0 ? 'sin ingresos' : undefined;
    const interestND =
      totalsKpi.coberturaIntereses === null ? 'sin gasto financiero' : undefined;
    const ndMotivos: KpiNdMotivos = totalsKpi.kpiNdMotivos ?? {};
    const isNd = (value: number | null | undefined) =>
      value === null || value === undefined || !Number.isFinite(value);
    /** Valor formateado, o el motivo del N/D (preprocesador → causa local → "ND"). */
    const withNdMotivo = (
      value: number | null | undefined,
      motivo: string | undefined,
      formatted: string,
      fallbackReason?: string,
    ): string => {
      if (!isNd(value)) return formatted;
      if (motivo) return motivo;
      if (pygApertura && fallbackReason === PYG_FLOW) return MOTIVO_PYG_APERTURA_BLOQUE;
      return fallbackReason && fallbackReason !== PYG_FLOW ? `ND (${fallbackReason})` : 'ND';
    };

    lines.push('');
    lines.push(
      '## KPIs PRE-CALCULADOS (preprocessor — fuente única, NO recalcular)',
    );
    if (totalsKpi.kpiBaseNota) {
      lines.push(`- Base de los KPIs: ${totalsKpi.kpiBaseNota}`);
    }
    lines.push(`- Razón Corriente: ${fmtRatio(totalsKpi.razonCorriente)}`);
    lines.push(`- Prueba Ácida: ${fmtRatio(totalsKpi.pruebaAcida)}`);
    lines.push(`- Endeudamiento Total: ${fmtPct(totalsKpi.endeudamientoTotal)}`);
    lines.push(
      `- Apalancamiento Financiero: ${withNdMotivo(
        totalsKpi.apalancamientoFinanciero,
        ndMotivos.apalancamientoFinanciero,
        fmtRatio(totalsKpi.apalancamientoFinanciero),
      )}`,
    );
    lines.push(
      `- Cobertura de Intereses: ${
        pygApertura && isNd(totalsKpi.coberturaIntereses)
          ? MOTIVO_PYG_APERTURA_BLOQUE
          : interestND
            ? `ND — ${interestND}`
            : fmtRatio(totalsKpi.coberturaIntereses)
      }`,
    );
    if (totalsKpi.margenBruto !== undefined) {
      lines.push(
        `- Margen Bruto (utilidad bruta / ingresos operacionales netos 41 − 4175): ${withNdMotivo(
          totalsKpi.margenBruto,
          ndMotivos.margenBruto,
          fmtPct(totalsKpi.margenBruto),
          PYG_FLOW,
        )}`,
      );
    }
    lines.push(
      `- Margen Operativo: ${withNdMotivo(
        totalsKpi.margenOperativo,
        ndMotivos.margenOperativo,
        fmtPct(totalsKpi.margenOperativo),
        PYG_FLOW,
      )}`,
    );
    lines.push(
      `- Margen Neto: ${withNdMotivo(totalsKpi.margenNeto, undefined, fmtPct(totalsKpi.margenNeto), PYG_FLOW)}`,
    );
    lines.push(`- ROE: ${withNdMotivo(totalsKpi.roe, ndMotivos.roe, fmtPct(totalsKpi.roe), PYG_FLOW)}`);
    lines.push(`- ROA: ${withNdMotivo(totalsKpi.roa, ndMotivos.roa, fmtPct(totalsKpi.roa), PYG_FLOW)}`);
    lines.push(
      `- Rotación de Activos: ${withNdMotivo(
        totalsKpi.rotacionActivos,
        ndMotivos.rotacionActivos,
        fmtRatio(totalsKpi.rotacionActivos),
        PYG_FLOW,
      )}`,
    );
    // Base de los días de cartera (niif-preproceso-25): cartera comercial neta
    // sobre ingresos operacionales netos anualizados. Snapshots anteriores al
    // campo `clientesNetos` conservan el rótulo histórico.
    const carteraLabel =
      totalsKpi.clientesNetos !== undefined
        ? 'Días de Cartera (cartera neta 1305 + 1310 − 1399 / ingresos operacionales netos 41 − 4175 anualizados × 365)'
        : 'Días de Cartera';
    lines.push(
      `- ${carteraLabel}: ${withNdMotivo(
        totalsKpi.diasCartera,
        ndMotivos.diasCartera,
        fmtDays(totalsKpi.diasCartera),
        revenueND ?? PYG_FLOW,
      )}`,
    );
    lines.push(
      `- Días de Inventario: ${withNdMotivo(
        totalsKpi.diasInventario,
        ndMotivos.diasInventario,
        fmtDays(totalsKpi.diasInventario),
        costsND ?? PYG_FLOW,
      )}`,
    );
    lines.push(
      `- Días de Proveedores: ${withNdMotivo(
        totalsKpi.diasProveedores,
        ndMotivos.diasProveedores,
        fmtDays(totalsKpi.diasProveedores),
        costsND ?? PYG_FLOW,
      )}`,
    );
    if (totalsKpi.cicloConversionEfectivo !== undefined) {
      lines.push(
        `- Ciclo de Conversión del Efectivo (días cartera + días inventario − días proveedores): ${withNdMotivo(
          totalsKpi.cicloConversionEfectivo,
          ndMotivos.cicloConversionEfectivo,
          fmtDays(totalsKpi.cicloConversionEfectivo),
          PYG_FLOW,
        )}`,
      );
    }
    if (typeof totalsKpi.capitalTrabajo === 'number') {
      lines.push(anchorLine('Capital de Trabajo (Activo Corriente − Pasivo Corriente)', totalsKpi.capitalTrabajo, undefined));
    }
    if (totalsKpi.clientesNetos !== undefined) {
      lines.push(
        totalsKpi.clientesNetos === null
          ? '- Cartera comercial neta (1305 + 1310 − 1399): N/D — el balance no trae cuentas de clientes 1305 / 1310'
          : anchorLine('Cartera comercial neta (1305 + 1310 − 1399)', totalsKpi.clientesNetos, undefined),
      );
    }
    lines.push(...renderEbitdaLines(snap, totalsKpi.ebitda, ndMotivos.ebitda, pygApertura));
    if (totalsKpi.clasificacionSupuesta) {
      lines.push(`- Supuesto de clasificación corriente / no corriente: ${totalsKpi.clasificacionSupuesta}`);
    }
    lines.push(
      '- AUTORIDAD: estos KPIs son VINCULANTES. NO los recalcules. Cita los valores LITERALMENTE; cuando un KPI sea "ND"/"N/D", DECLARA "N/D" con el motivo publicado junto a él — NUNCA inventes un valor de respaldo.',
    );
  }

  if (discrepancies.length > 0) {
    lines.push('- Discrepancias detectadas:');
    for (const d of discrepancies.slice(0, 10)) {
      lines.push(`  * ${d}`);
    }
    if (discrepancies.length > 10) {
      lines.push(`  * ...y ${discrepancies.length - 10} mas.`);
    }
  } else {
    lines.push('- Discrepancias detectadas: ninguna.');
  }

  // ---------------------------------------------------------------------------
  // Curator NIIF — campos vinculantes derivados de las reglas R1, R5, R6, R7.
  // Solo emitimos cada seccion cuando el campo respectivo existe en el snapshot
  // y aporta informacion (no emitimos secciones vacias).
  // ---------------------------------------------------------------------------

  // --- Seccion A — Reclasificaciones aplicadas (Curator R1) ---
  const appliedReclassifications = Array.isArray(snap.reclassifications)
    ? snap.reclassifications.filter((r) => r.applied === true)
    : [];
  if (appliedReclassifications.length > 0) {
    lines.push('');
    lines.push('## Reclasificaciones aplicadas (Curator R1)');
    for (const r of appliedReclassifications) {
      const transfer =
        typeof r.effectiveTransferCop === 'number'
          ? r.effectiveTransferCop
          : r.amountCop;
      const footnote = (r.balanceFootnoteText || r.justification || '').trim();
      lines.push(
        `- ${r.accountCode} (${r.accountName}): saldo acreedor ${fmtCop(transfer)} ` +
          `reclasificado a cuenta virtual 2810ZZ-${r.accountCode}. ` +
          `Justificacion: ${footnote} (NIC 1 parr. 32 — no compensacion).`,
      );
    }
  }

  // --- Seccion A2 — Cierre Virtual aplicado (Curator R8) ---
  // R8 corre antes que R5 en `runCurator`. Cuando hay actividad P&L (clases 4-7),
  // R8 SIEMPRE inyecta 3605VC con la utilidad dinámica del periodo. Desde la
  // auditoría 2026-09 NO absorbe residuales (centsAdjustment = 0): un
  // descuadre que el resultado no explica queda visible y bloqueante
  // (niif-preproceso-16). El LLM debe ver explícitamente este ajuste para no
  // alucinar la utilidad del ejercicio contra el saldo CSV de 3605 (que R8
  // anula a 0).
  const vcAdj = snap.virtualCloseAdjustment;
  if (vcAdj) {
    lines.push('');
    lines.push('## Cierre Virtual aplicado (Curator R8)');
    lines.push(
      `- Utilidad dinámica del periodo (Clase 4 − 5 − 6 − 7): ` +
        `${fmtCop(vcAdj.dynamicNetIncome)} → inyectada en cuenta virtual ` +
        `${vcAdj.virtualCurrentCode} (${vcAdj.virtualCurrentName}).`,
    );
    lines.push(
      `- Saldo CSV en 3605 al ingresar al Curator: ` +
        `${fmtCop(vcAdj.csvUtilidadEjercicio)} ` +
        `(anulado a 0 por R8 — la utilidad autoritativa es la dinámica).`,
    );
    if (vcAdj.reclassifiedFrom3605) {
      lines.push(
        `- Reclasificación 3605 → ${vcAdj.virtualRetainedCode}: ` +
          `${fmtCop(vcAdj.reclassifiedAmount)} ` +
          `(${vcAdj.virtualRetainedName}).`,
      );
    }
    if (vcAdj.blocking) {
      const raw = vcAdj.unexplainedResidualRaw;
      const residual =
        typeof raw === 'string' && /^-?\d+\.\d{2}$/.test(raw)
          ? formatCopFromCents(BigInt(raw.replace('.', '')), false)
          : fmtCop(vcAdj.unexplainedResidual ?? vcAdj.residualGapBeforeCents);
      lines.push(
        `- Descuadre NO explicado por el resultado del ejercicio: ${residual} ` +
          `(bloqueante). R8 no lo absorbe: Activo − Pasivo − Patrimonio ≠ 0.`,
      );
    }
    lines.push(
      `- Total Patrimonio post-R8 (autoritativo): ` +
        `${fmtCop(vcAdj.reconciledEquity)}.`,
    );
    lines.push(
      `- Sustento NIIF: Marco Conceptual NIIF parr. 4.37–4.53 ` +
        `(Reconocimiento) + NIC 1 parr. 16 (presentación de EEFF).`,
    );
  }

  // --- Seccion B — Anclaje patrimonial aplicado (Curator R5) ---
  if (
    typeof snap.equityAnchorAdjustment === 'number' &&
    Number.isFinite(snap.equityAnchorAdjustment) &&
    snap.equityAnchorAdjustment !== 0
  ) {
    lines.push('');
    lines.push('## Anclaje patrimonial aplicado (Curator R5)');
    lines.push(
      `- Brecha detectada: ${fmtCop(snap.equityAnchorAdjustment)} ` +
        `(Saldo Final ECP - Total Patrimonio Balance crudo)`,
    );
    lines.push(
      `- Ajuste a insertar en ECP: linea literal "Ajustes de Convergencia / ` +
        `Resultados Acumulados" por ${fmtCop(snap.equityAnchorAdjustment)} en ` +
        `columna "Resultados Acumulados".`,
    );
    if (totals && typeof totals.patrimonio === 'number') {
      lines.push(
        `- Total Patrimonio post-ajuste (autoritativo): ${fmtCop(totals.patrimonio)}`,
      );
    }
    lines.push(
      `- Sustento NIIF: NIC 1 parr. 106 (componentes del Estado de Cambios en el Patrimonio).`,
    );
  }

  // --- Seccion C0 — EFE del curator R2: NO se publica ---
  // recalculo-11: este bloque imprimía el EFE de R2 con "AUTORIDAD: estos
  // valores son VINCULANTES" mientras el prompt del Analista NIIF declaraba
  // que el EFE determinista lo reemplaza. R2 arranca de la utilidad acumulada
  // y, en el balance real de la auditoría, dejaba una brecha de
  // $1.559.097.749,11 que el determinista no tiene; Estrategia y Gobierno sólo
  // veían este bloque. La única fuente vinculante del EFE es ahora la sección
  // "EFE DETERMINISTA" que `buildBindingTotalsBlock` emite con los dos
  // periodos (`renderDeterministicCashFlowLines`).

  // --- Seccion C — Cierre de Flujo de Efectivo aplicado (Curator R6) ---
  if (
    typeof snap.cashFlowClosureAdjustment === 'number' &&
    Number.isFinite(snap.cashFlowClosureAdjustment) &&
    snap.cashFlowClosureAdjustment !== 0
  ) {
    lines.push('');
    lines.push('## Cierre de Flujo de Efectivo aplicado (Curator R6)');
    lines.push(
      `- Brecha absorbida: ${fmtCop(snap.cashFlowClosureAdjustment)} entre ` +
        `EFE neto antes y delta caja observado en PUC 11.`,
    );
    lines.push(
      `- Linea de absorcion a reportar: literal "Variaciones en Capital de Trabajo ` +
        `(ajuste de cierre)" en Actividades de Operacion, monto ` +
        `${fmtCop(snap.cashFlowClosureAdjustment)} (con su signo original).`,
    );
    lines.push(
      `- Si este bloque vinculante trae la sección "EFE DETERMINISTA" con cifras, ` +
        `ese EFE ya cierra contra PUC 11 y la línea de absorción anterior NO se reporta.`,
    );
    if (totals && typeof totals.efectivoCuenta11 === 'number') {
      lines.push(
        `- Efectivo al final del periodo (autoritativo): ${fmtCop(totals.efectivoCuenta11)}`,
      );
    }
    lines.push(`- Sustento NIIF: NIC 7 parr. 45 (componentes de efectivo).`);
  }

  // --- Seccion D — Advertencia de Valoracion (Curator R7) ---
  const presumed = snap.presumedCostWarning;
  if (presumed) {
    lines.push('');
    lines.push('## Advertencia de Valoracion (Curator R7) — NOTA INTERNA');
    const fmtPct = (n: number) =>
      Number.isFinite(n) ? `${(n * 100).toFixed(2)}%` : 'N/D';
    const fmtPctInt = (n: number) =>
      Number.isFinite(n) ? `${(n * 100).toFixed(0)}%` : 'N/D';
    lines.push(
      `- Margen bruto observado: ${fmtPct(presumed.observedGrossMargin)} ` +
        `(threshold ${fmtPctInt(presumed.thresholdGrossMargin)})`,
    );
    lines.push(`- Costo de Ventas reportado: ${fmtCop(presumed.reportedCogsCop)}`);
    lines.push(`- Inventario al cierre: ${fmtCop(presumed.inventoryCop)}`);
    lines.push(
      `- Costo de Ventas presunto bajo rotacion normal: ${fmtCop(presumed.presumedCogsCop)}`,
    );
    lines.push(`- Severidad: ${presumed.severidad}`);
    const calloutTitle = (presumed.calloutTitle || '').trim();
    const calloutBody = (presumed.calloutBody || '').trim();
    lines.push(
      `- Texto literal del callout: "${calloutTitle}" + cuerpo: "${calloutBody}"`,
    );
    lines.push(
      `- IMPORTANTE: este callout va SOLO en seccion "Notas Internas del Preparador". ` +
        `NO incluir en EEFF firmables. Sustento: NIC 2 parr. 25 (medicion de inventarios).`,
    );
  }

  return lines;
}

/**
 * Calcula la variacion porcentual con guardas para divisiones por 0.
 * Retorna 'ND' si el valor base es 0/null/undefined.
 */
function pctYoY(current: number | undefined, base: number | undefined): string {
  if (typeof current !== 'number' || typeof base !== 'number') return 'ND';
  if (!Number.isFinite(current) || !Number.isFinite(base)) return 'ND';
  if (base === 0) return current === 0 ? '0,00%' : 'ND';
  const pct = ((current - base) / Math.abs(base)) * 100;
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
}

function absDelta(current: number | undefined, base: number | undefined): string {
  if (typeof current !== 'number' || typeof base !== 'number') return 'ND';
  return fmtCop(current - base);
}

/**
 * Sección "EFE DETERMINISTA" del bloque vinculante: el mismo EFE
 * (`buildDeterministicCashFlow`) que el Analista NIIF recibe renglón a renglón
 * como "EFE VINCULANTE" y que el gate V3 evalúa. Es la única fuente de cifras
 * de flujo de efectivo que ven Estrategia y Gobierno (recalculo-11).
 */
function renderDeterministicCashFlowLines(
  primary: PeriodSnapshot,
  comparative: PeriodSnapshot | null,
): string[] {
  const lines: string[] = [''];
  const efe = comparative ? buildDeterministicCashFlow(primary, comparative) : null;
  if (!efe) {
    lines.push('## EFE DETERMINISTA (NIC 7) — no es calculable');
    lines.push(
      '- Sin periodo comparativo no hay saldo de apertura contra el cual medir variaciones ' +
        '(NIC 7 ¶1): el EFE por método indirecto no es calculable. NO presentes cifras de flujo ' +
        'de efectivo por actividades ni dividendos estimados; la única cifra defendible es el ' +
        'saldo de efectivo al cierre (PUC 11).',
    );
    return lines;
  }

  const sectionLabel: Record<string, string> = {
    operating: 'Actividades de Operación',
    investing: 'Actividades de Inversión',
    financing: 'Actividades de Financiación',
  };
  const money = (cents: bigint) => `${formatCopFromCents(cents)} COP ${moneyCopToken(cents)}`;

  lines.push(
    `## EFE DETERMINISTA (NIC 7 — única fuente vinculante del EFE, ${efe.comparativePeriod} → ${efe.primaryPeriod})`,
  );
  lines.push(
    '- Calculado desde el balance de prueba por método indirecto; es el mismo EFE que el ' +
      'Analista NIIF recibe renglón a renglón. Ninguna otra cifra de flujo de efectivo es vinculante.',
  );
  for (const section of efe.sections) {
    lines.push(`- Flujo neto ${sectionLabel[section.section]}: ${money(section.netFlowCents)}`);
  }
  lines.push(`- Variación neta de efectivo: ${money(efe.netChangeCents)}`);
  lines.push(`- Variación observada en PUC 11: ${money(efe.observedChangeCents)}`);
  lines.push(`- Brecha de reconciliación: ${money(efe.reconciliationGapCents)}`);
  lines.push(`- Reconciliado: ${efe.reconciled ? 'sí' : 'no'}`);
  lines.push(
    efe.dividendEvidence.found
      ? `- Distribución a socios con evidencia en el balance (${efe.dividendEvidence.accounts.join(', ')}): ` +
          `${money(efe.dividendEvidence.cashFlowCents)} ya incluida en financiación.`
      : '- Dividendos: NO hay evidencia en el balance (sin movimiento en PUC 2360 ni en el grupo 35). ' +
          'NO presentes dividendos en el EFE, ni "estimados" ni de ninguna otra clase (NIC 7 ¶43).',
  );
  return lines;
}

/** Factor de cada unidad confirmada hacia pesos, en texto. */
const FACTOR_UNIDAD_TEXTO = { miles: '1.000', millones: '1.000.000' } as const;

/**
 * Unidad de las cifras y notas de ingesta (cross-dep P4). Con la unidad
 * confirmada en miles o millones, el preprocesador reexpresa cada importe a
 * pesos, pero los agentes también leen los DATOS CONTABLES EN BRUTO, que
 * siguen en la unidad del archivo con sólo la directiva `[unidad-confirmada=…]`
 * delante: sin decirlo, una nota que citara el saldo de una cuenta del texto
 * crudo salía 1.000 veces menor. Las notas de ingesta (unidad reexpresada,
 * vencimientos declarados, fecha de corte, supuestos de la clase 7) se citan
 * tal cual desde las filas del preprocesado. Vacío si no hay nada que decir.
 */
function renderIngestaLines(preprocessed: unknown, rawData: string): string[] {
  const pp = isPreprocessedBalance(preprocessed) ? preprocessed : undefined;
  const lines: string[] = [];
  const unidad = leerDirectivasIngesta(rawData ?? '').unidadConfirmada;
  if (pp && (unidad === 'miles' || unidad === 'millones')) {
    const factor = FACTOR_UNIDAD_TEXTO[unidad];
    lines.push('UNIDAD DE LAS CIFRAS (confirmada por el usuario):');
    lines.push(
      `- Los TOTALES VINCULANTES están en PESOS colombianos: el preprocesador reexpresó cada importe ` +
        `desde ${unidad} de pesos (× ${factor}) a centavos exactos.`,
    );
    lines.push(
      `- Los DATOS CONTABLES EN BRUTO (la tabla de cuentas tras la directiva [unidad-confirmada=${unidad}]) ` +
        `siguen en ${unidad.toUpperCase()} de pesos: el saldo de una cuenta leído allí vale × ${factor} en pesos.`,
    );
    lines.push(
      '- NUNCA presentes un importe de los datos en bruto como pesos. Si citas el saldo de una cuenta, ' +
        `entonces usa su valor en pesos (× ${factor}); de lo contrario cita la cifra vinculante.`,
    );
    lines.push('');
  }
  if (pp) {
    const periods = new Set(pp.periods.map((p) => p.period));
    const notas = new Set<string>();
    for (const row of pp.rawRows ?? []) {
      for (const nota of row.notasIngesta ?? []) {
        if (nota.period !== null && !periods.has(nota.period)) continue;
        notas.add(nota.period ? `[${nota.period}] ${nota.message}` : nota.message);
      }
    }
    if (notas.size > 0) {
      lines.push('NOTAS DE INGESTA (cómo se leyó el archivo; cítalas en las notas técnicas sin alterar sus cifras):');
      for (const n of notas) lines.push(`- ${n}`);
      lines.push('');
    }
  }
  return lines;
}

/**
 * Sección "EFE Y ECP DEL PERIODO COMPARATIVO" del bloque vinculante
 * (auditoría 2026-09-24, pendiente #3 — NIIF para las PYMES 3.14). Estrategia
 * y Gobierno citan tendencias de flujo de efectivo o de patrimonio sólo desde
 * aquí: cifras calculadas desde el corte anterior al comparativo, o la nota
 * de comparativo no presentado (pide ese corte) cuando el balance no lo trae.
 */
function renderComparativeStatementsLines(basis: ComparativeStatementsBasis | null): string[] {
  if (!basis) return [];
  const lines: string[] = [''];
  const money = (cents: bigint) => `${formatCopFromCents(cents)} COP ${moneyCopToken(cents)}`;
  lines.push(`## EFE Y ECP DEL PERIODO COMPARATIVO ${basis.comparativePeriod} (deterministas)`);
  const efe = basis.cashFlow;
  if (efe) {
    const sectionLabel: Record<string, string> = {
      operating: 'Actividades de Operación',
      investing: 'Actividades de Inversión',
      financing: 'Actividades de Financiación',
    };
    lines.push(
      `- EFE ${efe.comparativePeriod} → ${efe.primaryPeriod}, calculado desde el corte ${basis.openingPeriod}:`,
    );
    for (const section of efe.sections) {
      lines.push(`  - Flujo neto ${sectionLabel[section.section]}: ${money(section.netFlowCents)}`);
    }
    lines.push(`  - Variación neta de efectivo: ${money(efe.netChangeCents)}`);
    lines.push(`  - Efectivo al inicio: ${money(efe.cashOpeningCents)}; al final: ${money(efe.cashClosingCents)}`);
  } else {
    lines.push(`- EFE: ${basis.cashFlowNote}`);
  }
  const rows = basis.equityRows;
  if (rows && rows.length > 0) {
    const opening = rows[0];
    const closing = rows[rows.length - 1];
    lines.push(
      `- ECP: patrimonio al inicio ${money(BigInt(opening.total))}; al cierre ${money(BigInt(closing.total))}.`,
    );
  } else {
    lines.push(`- ECP: ${basis.equityNote}`);
  }
  lines.push(
    '- Sin estas cifras no hay tendencia del flujo de efectivo ni del patrimonio entre periodos que citar.',
  );
  return lines;
}

/**
 * Construye el bloque Markdown "TOTALES VINCULANTES" que se inyecta a los 3
 * agentes. Este bloque es la fuente de verdad: los agentes deben citar estas
 * cifras textualmente y no re-calcularlas.
 *
 * Multiperiodo: si `preprocessed.periods.length >= 2`, emite una seccion por
 * periodo + tabla de variacion YoY entre primary y comparative. Si solo hay
 * 1 periodo, emite el bloque simple legacy.
 *
 * `rawData` (el texto que leen los agentes) aporta la unidad confirmada: con
 * ella el bloque declara que los totales están en pesos y el bruto no.
 */
function buildBindingTotalsBlock(preprocessed: unknown, rawData = ''): string {
  const primary = getPrimarySnapshot(preprocessed);
  const comparative = getComparativeSnapshot(preprocessed);

  if (!primary) {
    // Si no hay preprocesado, devolvemos un bloque minimo explicito para
    // que el agente sepa que no tiene anclas numericas pre-calculadas.
    return [
      'TOTALES VINCULANTES (pre-calculados por 1+1 — NO los modifiques):',
      '- No se pudo pre-calcular totales vinculantes desde los datos recibidos.',
      '  Usa las cifras de los auxiliares y declaralo explicitamente en las',
      '  notas tecnicas.',
    ].join('\n');
  }

  const lines: string[] = [];
  lines.push('TOTALES VINCULANTES (pre-calculados por 1+1 — NO los modifiques):');
  lines.push('');
  lines.push(...renderIngestaLines(preprocessed, rawData));
  lines.push(`=== Periodo actual (${primary.period}) ===`);
  lines.push(...renderSnapshotLines(primary));

  if (comparative) {
    lines.push('');
    lines.push(`=== Periodo comparativo (${comparative.period}) ===`);
    lines.push(...renderSnapshotLines(comparative));

    const pT = deriveControlTotalsFromSnapshot(primary);
    const cT = deriveControlTotalsFromSnapshot(comparative);
    // ingesta-09: sin P&G del comparativo (saldos de apertura) no hay
    // variación de resultados; los saldos del ESF sí son comparables.
    // W5-2: un flujo sólo se compara entre periodos de IGUAL duración
    // (`periodosDeIgualDuracion`, fuente única NM-01): un acumulado a junio
    // frente a un año completo no es una variación.
    const igualDuracion = periodosDeIgualDuracion(primary.period, comparative.period);
    const duracion = (period: string) => {
      const meses = mesesDelPeriodo(period);
      return meses === null ? `${period} = duración no derivable` : `${period} = ${meses} meses`;
    };
    const pygYoY = (label: string, current: number | undefined, base: number | undefined) => {
      if (comparative.saldosDeApertura === true) {
        return `- ${label}: ND (el comparativo ${comparative.period} es de saldos de apertura: sin P&G del periodo)`;
      }
      if (!igualDuracion) {
        return (
          `- ${label}: N/D (periodos de distinta duración: ${duracion(primary.period)} vs ` +
          `${duracion(comparative.period)}; la variación de resultados sólo compara periodos de igual duración)`
        );
      }
      return `- ${label}: ${absDelta(current, base)} (${pctYoY(current, base)})`;
    };
    if (pT && cT) {
      lines.push('');
      lines.push(`=== Variacion YoY (${primary.period} vs ${comparative.period}) ===`);
      lines.push(
        `- Activo: ${absDelta(pT.activo, cT.activo)} (${pctYoY(pT.activo, cT.activo)})`,
      );
      lines.push(
        `- Pasivo: ${absDelta(pT.pasivo, cT.pasivo)} (${pctYoY(pT.pasivo, cT.pasivo)})`,
      );
      lines.push(
        `- Patrimonio: ${absDelta(pT.patrimonio, cT.patrimonio)} (${pctYoY(pT.patrimonio, cT.patrimonio)})`,
      );
      // Ingresos NETOS de devoluciones 4175 (base de la utilidad neta), nunca
      // la Σ firmada de la clase 4 (recalculo-final-01).
      const netos = (t: ControlTotalsInput) => (t as { ingresosNetos?: number }).ingresosNetos;
      lines.push(pygYoY('Ingresos netos (neto de devoluciones 4175)', netos(pT), netos(cT)));
      lines.push(pygYoY('Gastos', pT.gastos, cT.gastos));
      lines.push(pygYoY('Utilidad Neta', pT.utilidadNeta, cT.utilidadNeta));
    }
    lines.push('');
    lines.push(
      'REGLA MULTIPERIODO: las cifras de cada periodo son AUTORITARIAS para ese periodo. Tus estados financieros, KPIs y notas DEBEN producir DOS columnas (actual + comparativo) + variacion. Si una cifra del comparativo es 0, declarala como $0,00. Si NO existe, declarala como ND. NUNCA omitas el periodo comparativo silenciosamente.',
    );
    if (comparative.saldosDeApertura === true) {
      lines.push(
        `REGLA SALDOS DE APERTURA: el comparativo ${comparative.period} proviene de la columna de saldo inicial/anterior. ` +
          'Presenta su estado de situación financiera (apertura), pero su estado de resultados comparativo, ' +
          'sus KPIs de resultados y las variaciones de resultados son N/D — nunca $0,00 ni una variación calculada. ' +
          'En el JSON: grossProfitComparative, operatingProfitComparative, netIncomeComparative, oriComparative y ' +
          'amountComparative de cada renglón del estado de resultados = null.',
      );
    }
  } else {
    lines.push('');
    lines.push(
      'NOTA: solo hay un periodo en el balance — modo single-period. Declara "Sin periodo comparativo disponible" en cada estado financiero.',
    );
  }

  lines.push(...renderDeterministicCashFlowLines(primary, comparative));
  lines.push(
    ...renderComparativeStatementsLines(
      buildComparativeStatementsBasis(preprocessed as ComparativeStatementsSource),
    ),
  );

  lines.push('');
  lines.push(
    'REGLA: Estos totales son VINCULANTES. Tus estados financieros y notas DEBEN reflejarlos exactamente.',
  );

  // Bloque legacy "lines" para compat con la rama if(!totals) — mantenemos el
  // nombre `lines` pero ya no entra al for de duplicados; retornamos directo.
  return lines.join('\n');
}

/**
 * Heuristica no-fatal: verifica si el output del Agente 1 cita alguno de los
 * totales numericos vinculantes. Si no, el orchestrator emite un warning via
 * onProgress (sin abortar — los Agentes 2/3 aun tienen el bindingTotals).
 */
function niifOutputMentionsBindingTotals(
  fullContent: string,
  preprocessed: unknown,
): boolean {
  const totals = deriveControlTotals(preprocessed);
  if (!totals) return true; // no hay anclas -> no podemos invalidar

  const candidates: number[] = [
    totals.activo,
    totals.pasivo,
    totals.patrimonio,
    totals.utilidadNeta,
  ].filter(
    (n): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) > 1,
  );

  if (candidates.length === 0) return true;

  // Comparamos contra el texto sin espacios (para tolerar "$ 1.234.567" etc.)
  const text = fullContent.replace(/\s+/g, '');
  for (const val of candidates) {
    const asInt = Math.round(Math.abs(val)).toString();
    const withDotThousands = asInt.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    const withCommaThousands = asInt.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const variants = [asInt, withDotThousands, withCommaThousands];
    for (const v of variants) {
      if (v.length >= 3 && text.includes(v)) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Sub-orchestrators (Wave 3.F1) — phase splitting
// ---------------------------------------------------------------------------
// El endpoint legacy `/api/financial-report` ejecuta los 3 stages NIIF +
// Strategy + Governance en una sola request. Con NIIF chunked (3 passes
// internos) + Strategy + Governance, la latencia acumulada excede el budget
// Vercel Pro+Fluid Compute para reportes complejos y rompe el SSE stream.
//
// La solución: 3 endpoints separados (`/niif`, `/strategy`, `/governance`)
// cada uno con su propio `maxDuration` independiente. Las funciones siguientes
// son los sub-orchestrators reutilizables:
//
//   prepareFinancialContext  — Stage 0 (ERP pull, preprocess, adjustments,
//                              gate, bindingTotalsBlock, eliteFor*). Comparte
//                              estado entre los 3 phase runners.
//   runNiifPhase             — Stage 1 (NIIF Analyst 3-pass chunked).
//   runStrategyPhase         — Stage 2 (Strategy Director).
//   runGovernancePhase       — Stage 3 (Governance Specialist).
//
// El legacy `orchestrateFinancialReport` queda como composer secuencial que
// llama a los 3 phase runners — backward-compat total (export route, tests).
// ---------------------------------------------------------------------------

/**
 * Resultado de `prepareFinancialContext` — todo lo que los phase runners
 * necesitan para invocar a su agente correspondiente. Expuesto para que los
 * route handlers `/niif` puedan reusar Stage 0 sin re-implementar la logica.
 */
export interface FinancialPipelineContext {
  effectiveRawData: string;
  effectiveCompany: CompanyInfo;
  preprocessed: unknown;
  ppForAgents: PreprocessedBalance | undefined;
  bindingTotalsBlock: string;
  /**
   * Modo del reporte derivado deterministically por `deriveReportMode()`
   * (spec v8.1 §2). Controla absolutamente toda decisión narrativa de los
   * 3 agentes secuenciales (verbos permitidos, layout de estados financieros,
   * copy del resumen ejecutivo).
   *
   * Default seguro `'COMPARATIVO_COMPLETO'` cuando no hay `ppForAgents`
   * (fallback: el comportamiento legacy preserva al máximo la riqueza
   * narrativa). F4-F6 leen este campo desde los prompt builders.
   */
  reportMode: ReportMode;
  eliteForNiif: {
    comparativosImpracticables: boolean | undefined;
    actividadInferida: { sectorCIIU: string; descripcion: string; evidencia?: string } | undefined;
    reclasificacionesNoCompensacion:
      | Array<{
          cuenta_origen: string;
          saldo_invertido_centavos: bigint;
          cuenta_destino_pasivo: string;
          motivo_norma: string;
        }>
      | undefined;
    saldoAFavorImpuestoCents: bigint | undefined;
  };
  eliteForStrategy: {
    comparativosImpracticables: boolean | undefined;
    actividadInferida: { sectorCIIU: string; descripcion: string; evidencia?: string } | undefined;
  };
  eliteForGovernance: {
    comparativosImpracticables: boolean | undefined;
    actividadInferida: { sectorCIIU: string; descripcion: string; evidencia?: string } | undefined;
  };
  /** Detalle de ajustes aplicados via Doctor de Datos (Phase 2). */
  adjustmentsApplicationDetail: ReturnType<typeof applyAdjustments> | null;
  /** Lista de ajustes confirmados que se intentaron aplicar. */
  appliedAdjustments: NonNullable<AdjustmentLedger['adjustments']>;
  /**
   * Bloque Âncora — cifras determinísticas (CCV NIIF A01..A19/X01..X04 +
   * CCV Fiscal F01..F10 + checks + nitDigito) calculadas desde el
   * PreprocessedBalance. Disponible para los Agentes 2 (Strategy), 3
   * (Governance) y el pipeline Escudo como fuente de verdad numérica que
   * NO depende del LLM. Siempre presente en el contexto: cuando Stage 0 no
   * produjo `preprocessed`, `buildNiifAncora` devuelve un Âncora sentinela
   * (todos los campos a "0") MARCADO como tal (`isSentinelAncora`). Ese
   * sentinela es interno: `runNiifPhase` lo emite como `null` y ninguna
   * superficie debe leer sus ceros como cifras del cliente.
   */
  ancora: NiifAncora;
  /**
   * Capa El Escudo — snapshot fiscal determinístico (F01-F10 + calendario DIAN
   * + alertas + Score de Riesgo DIAN) calculado en Stage 0 reutilizando
   * `buildFiscalAnchor` + `computeRiskScore`. `undefined` cuando no hay
   * `ppForAgents` o el cálculo determinístico falla — el pipeline NIIF no
   * aborta. Ver docs/wave-notes/escudo-autowire-contract.md §4.1.
   */
  fiscalSnapshot?: FiscalSnapshot;
  /**
   * Pre-vuelo del gate de emitibilidad (V1..V15 sin los checks que dependen del
   * texto del informe, que aún no existe en Stage 0).
   *
   * Se calcula AQUÍ a propósito. `prepareFinancialContext` es la única función
   * que atraviesan tanto el camino legacy (`orchestrateFinancialReport`) como
   * el partido (los cuatro endpoints), así que es el único punto donde el gate
   * cubre a los dos. Hasta la auditoría 2026-08 el gate sólo vivía dentro del
   * `@deprecated orchestrateFinancialReport`, es decir: no corría para ningún
   * usuario real.
   *
   * `undefined` cuando no hubo snapshot primario que evaluar.
   */
  preflight?: AuditReportEmittableResult;
}

/**
 * Stage 0 compartido: ERP pull → preprocess → ajustes → gate → bindingTotals.
 *
 * Lanza `BalanceValidationError` si el balance no cuadra (o sus hojas son
 * incompatibles), CON o SIN `options.provisional`: el override del Doctor de
 * Datos no levanta el gate aritmético de Stage 0 —un balance descuadrado no
 * produce cifras vinculantes ni siquiera como borrador—; sólo marca BORRADOR
 * el consolidado (post-render en el legacy `orchestrateFinancialReport`, en
 * /consolidate con `consolidateSplitReport({ provisional })` en el camino
 * partido; pipeline-flujo-21). Los route handlers (legacy y nuevos) capturan
 * ese error y devuelven 422.
 */
export async function prepareFinancialContext(
  request: FinancialReportRequest,
  options: OrchestrateFinancialOptions = {},
): Promise<FinancialPipelineContext> {
  const { rawData, company } = request;
  const { onProgress } = options;

  // ---------------------------------------------------------------------------
  // Stage 0.0: Auto-pull desde ERP si el caller no entrego rawData explicito
  // ---------------------------------------------------------------------------
  let effectiveRawData = rawData;
  if (!effectiveRawData?.trim() && options?.erpConnections?.length && options?.period) {
    try {
      effectiveRawData = await pullTrialBalanceForPeriod(
        options.erpConnections,
        options.period,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      onProgress?.({ type: 'error', message: `erp_pull_failed: ${message}` });
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // Stage 0: Preprocess (idempotente) — genera los totales vinculantes
  // ---------------------------------------------------------------------------
  // El rawData de la UI puede llegar con el informe de validación de
  // /api/upload antepuesto (clientes anteriores al campo `rawData` del upload)
  // o como bloques `[period=…]` de un XLSX. Se lee con el MISMO helper que el
  // upload (`parseUploadedTrialBalanceText`) y el informe, que es texto
  // derivado, no viaja al LLM como dato (ingesta-01).
  const dataSection = extractUploadDataSection(effectiveRawData ?? '');
  if (dataSection.hadValidationReport) {
    effectiveRawData = dataSection.data;
  }
  let preprocessed: unknown = options.preprocessed;
  if (!preprocessed) {
    try {
      const parsedRaw = parseUploadedTrialBalanceText(effectiveRawData ?? '');
      for (const w of parsedRaw.warnings) {
        onProgress?.({ type: 'stage_progress', stage: 1, detail: `Ingesta: ${w}` });
      }
      if (parsedRaw.rows.length > 0) {
        // ingesta-09: la columna de saldo inicial/anterior se marca como
        // apertura (P&G comparativo y KPIs de resultados N/D).
        preprocessed = preprocessTrialBalance(parsedRaw.rows, {
          openingPeriods: parsedRaw.openingPeriods,
        });
      }
    } catch (err) {
      if (err instanceof TrialBalanceIngestError) {
        // Hojas/periodos incompatibles: no se elige una versión en silencio.
        throw new BalanceValidationError(err.reasons, []);
      }
      console.warn(
        '[financial-orchestrator] Preprocess fallo:',
        err instanceof Error ? err.message : err,
      );
    }
    // Un balance tabular que no produjo preprocesado NO continúa como si
    // tuviera cifras vinculantes: sin filas no hay totales, gate ni anclas, y
    // el informe saldría de lo que el LLM lea del texto. Se detiene con motivo
    // (422). El texto no tabular (OCR de PDF/imagen) sigue su camino y el
    // bloque vinculante declara explícitamente que no hay totales.
    if (!preprocessed && looksLikeTabularTrialBalance(effectiveRawData ?? '')) {
      throw new BalanceValidationError(
        [
          'No se pudieron leer las filas del balance de prueba: el archivo tiene códigos de cuenta ' +
            'pero su primera fila no es un encabezado reconocible (código, nombre, saldo / débito / ' +
            'crédito) o las cifras no se pudieron interpretar. Sin filas no hay totales vinculantes ' +
            'para el informe. Deje el encabezado de columnas en la primera fila y vuelva a cargarlo.',
        ],
        [],
      );
    }
  }

  // Stage 0.4: Aplicar adjustmentLedger
  const appliedAdjustments =
    options.adjustmentLedger?.adjustments?.filter((a) => a.status === 'applied') ?? [];
  let adjustmentsApplicationDetail: ReturnType<typeof applyAdjustments> | null = null;
  if (
    appliedAdjustments.length > 0 &&
    preprocessed &&
    typeof preprocessed === 'object' &&
    isPreprocessedBalance(preprocessed)
  ) {
    // Un ajuste confirmado anclado a un periodo que no existe en el balance:
    // `applyAdjustments` lo ignoraría con sólo un aviso en el log y el informe
    // saldría sin él. Se detiene con motivo (422), como el resto de Stage 0.
    const periodErrors = unknownAdjustmentPeriodReasons(preprocessed, appliedAdjustments);
    if (periodErrors.length > 0) throw new BalanceValidationError(periodErrors, []);
    adjustmentsApplicationDetail = applyAdjustments(preprocessed, appliedAdjustments);
    preprocessed = adjustmentsApplicationDetail.balance;
    onProgress?.({
      type: 'stage_progress',
      stage: 1,
      detail: `Doctor de Datos: ${appliedAdjustments.length} ajuste(s) aplicado(s) al balance antes de generar el reporte.`,
    });
  }

  // Stage 0.5: Gate de validacion aritmetica
  const balanceValidation = deriveValidation(preprocessed);
  if (balanceValidation.adjustments.length > 0) {
    for (const adj of balanceValidation.adjustments) {
      onProgress?.({
        type: 'stage_progress',
        stage: 1,
        detail: `Ajuste automatico: ${adj}`,
      });
    }
  }
  if (balanceValidation.blocking) {
    // ── Doctor de Datos: re-validacion post-ajustes ──────────────────────
    // `applyAdjustments` clona la `validation` de cada snapshot SIN
    // recalcularla (su contrato delega en `revalidate()`), asi que un
    // blocking pre-ajuste queda ESTANCADO aunque los ajustes confirmados por
    // el usuario hayan corregido el balance. Re-validamos sobre el balance
    // ajustado y usamos el resultado fresco para decidir el gate 422.
    const adjustedBalance = adjustmentsApplicationDetail?.balance ?? null;
    if (adjustedBalance) {
      const freshResults = adjustedBalance.periods.map((snap) =>
        revalidate(adjustedBalance, snap),
      );
      const freshErrors = freshResults.flatMap((r) => r.errors);
      // `revalidate` sólo mira la ecuación con tolerancia del 1 % del activo.
      // Los motivos persistentes del balance AJUSTADO no los levanta: la
      // integridad de la lectura no cambia con un ajuste, y `applyAdjustments`
      // re-ejecuta R8 (CUR-R8 refleja el residual post-ajuste al centavo);
      // CUR-R5 / CUR-R12 se conservan porque ningún ajuste de saldos los
      // re-evalúa (auditoría 2026-09, WP03 recalculo-03 / recalculo-08).
      const unresolved = [...freshErrors, ...balanceValidation.persistentReasons];
      if (unresolved.length > 0) {
        // Los ajustes no alcanzaron a corregir el balance: 422 con las
        // cifras post-ajuste (mas precisas que las razones estancadas).
        throw new BalanceValidationError(
          unresolved,
          balanceValidation.suggestedAccounts,
        );
      }
      onProgress?.({
        type: 'stage_progress',
        stage: 1,
        detail:
          'Doctor de Datos: re-validacion post-ajustes OK — el bloqueo pre-ajuste quedo obsoleto y fue levantado.',
      });
      for (const w of freshResults.flatMap((r) => r.warnings)) {
        onProgress?.({
          type: 'stage_progress',
          stage: 1,
          detail: `Re-validacion post-ajustes: ${w}`,
        });
      }
    } else {
      throw new BalanceValidationError(
        balanceValidation.reasons,
        balanceValidation.suggestedAccounts,
      );
    }
  }

  const bindingTotalsBlock = buildBindingTotalsBlock(preprocessed, effectiveRawData ?? '');

  // ELITE CONTEXT — lectura defensiva
  const ppLoose = preprocessed as unknown as
    | {
        comparativos_impracticables?: boolean;
        actividadInferida?: { sectorCIIU?: string; descripcion?: string; evidencia?: string };
        reclasificacionesNoCompensacion?: Array<{
          cuenta_origen?: string;
          saldo_invertido_centavos?: bigint | number;
          cuenta_destino_pasivo?: string;
          motivo_norma?: string;
        }>;
      }
    | undefined;

  const eliteActividadInferida = ppLoose?.actividadInferida
    ? {
        sectorCIIU: ppLoose.actividadInferida.sectorCIIU ?? '',
        descripcion: ppLoose.actividadInferida.descripcion ?? '',
        evidencia: ppLoose.actividadInferida.evidencia,
      }
    : undefined;

  const eliteReclasif = Array.isArray(ppLoose?.reclasificacionesNoCompensacion)
    ? ppLoose!.reclasificacionesNoCompensacion!.map((r) => ({
        cuenta_origen: r.cuenta_origen ?? '',
        saldo_invertido_centavos: BigInt(r.saldo_invertido_centavos ?? 0),
        cuenta_destino_pasivo: r.cuenta_destino_pasivo ?? '',
        motivo_norma: r.motivo_norma ?? '',
      }))
    : undefined;

  const elitePrimaryCents = getPrimarySnapshot(preprocessed)?.controlTotals?.cents as
    | (Record<string, unknown> & { saldoAFavorImpuesto?: bigint })
    | undefined;

  const eliteSaldoAFavor =
    typeof elitePrimaryCents?.saldoAFavorImpuesto === 'bigint'
      ? elitePrimaryCents.saldoAFavorImpuesto
      : undefined;

  const eliteForNiif = {
    comparativosImpracticables: ppLoose?.comparativos_impracticables,
    actividadInferida: eliteActividadInferida,
    reclasificacionesNoCompensacion: eliteReclasif,
    saldoAFavorImpuestoCents: eliteSaldoAFavor,
  };

  const eliteForStrategy = {
    comparativosImpracticables: ppLoose?.comparativos_impracticables,
    actividadInferida: eliteActividadInferida,
  };

  const eliteForGovernance = {
    comparativosImpracticables: ppLoose?.comparativos_impracticables,
    actividadInferida: eliteActividadInferida,
  };

  // Multiperiodo: autocompletar comparativePeriod si falta
  let effectiveCompany = company;
  if (
    !effectiveCompany.comparativePeriod &&
    Array.isArray(effectiveCompany.detectedPeriods) &&
    effectiveCompany.detectedPeriods.length >= 2
  ) {
    const dp = effectiveCompany.detectedPeriods;
    effectiveCompany = {
      ...effectiveCompany,
      comparativePeriod: dp[dp.length - 2],
    };
  } else {
    const ppPeriods =
      preprocessed && typeof preprocessed === 'object'
        ? (preprocessed as { periods?: PeriodSnapshot[] }).periods ?? []
        : [];
    if (ppPeriods.length >= 2) {
      const detected = ppPeriods.map((p) => p.period);
      effectiveCompany = {
        ...effectiveCompany,
        detectedPeriods: detected,
        comparativePeriod:
          effectiveCompany.comparativePeriod ?? detected[detected.length - 2],
      };
    }
  }

  const ppForAgents: PreprocessedBalance | undefined =
    preprocessed && isPreprocessedBalance(preprocessed) ? preprocessed : undefined;

  // Spec v8.1 §2 — derivar el modo del reporte determinísticamente desde el
  // preprocesado. Sin un `PreprocessedBalance` bien formado caemos al default
  // `COMPARATIVO_COMPLETO` (riqueza narrativa completa, backward compatible).
  const reportMode: ReportMode = ppForAgents
    ? deriveReportMode(ppForAgents)
    : 'COMPARATIVO_COMPLETO';

  // Âncora y snapshot fiscal (Capa 5): una sola función para /niif,
  // /consolidate y /export sin referencia (I5-4).
  const { ancora, fiscalSnapshot } = deriveReportSidecars({
    preprocessed: ppForAgents,
    company: effectiveCompany,
    rawData: effectiveRawData,
  });

  // ---------------------------------------------------------------------------
  // Pre-vuelo del gate de emitibilidad.
  // ---------------------------------------------------------------------------
  // No lanza: el objetivo es que la señal EXISTA y viaje, no romper pipelines
  // en curso. Quien decide el artefacto es el consumidor (la UI bloquea la
  // descarga; el informe se sella). Lo que ya no puede pasar es que el gate
  // esté escrito, testeado y sin correr para nadie.
  let preflight: AuditReportEmittableResult | undefined;
  const preflightSnapshot = getPrimarySnapshot(preprocessed);
  if (preflightSnapshot) {
    try {
      const extractedMetaPreflight =
        getExtractedMetadataFromPreprocessed(preprocessed) ??
        extractCompanyMetadata(effectiveRawData ?? '');
      preflight = auditReportEmittable(
        { consolidatedReport: '' } as unknown as FinancialReport,
        preflightSnapshot,
        {
          razonSocialFromFile: extractedMetaPreflight?.razonSocialFromFile ?? null,
          nitFromFile: extractedMetaPreflight?.nitFromFile ?? null,
          nit: effectiveCompany.nit ?? null,
          niifGroup: effectiveCompany.niifGroup ?? 2,
          tipoSocietario: normalizeTipoSocietario(effectiveCompany.entityType),
          estatutosRequierenReservaLegal: getEstatutosFlag(effectiveCompany),
          regimenTributario: regimenTributarioParaGate(effectiveCompany),
        },
        {
          comparativos_impracticables: ppForAgents?.comparativos_impracticables,
          actividadInferida: ppForAgents?.actividadInferida,
          reclasificacionesNoCompensacion: ppForAgents?.reclasificacionesNoCompensacion,
        },
        // V3 sobre el EFE determinista también en Stage 0 (recalculo-11).
        // `collectNiifGateMessages` descarta V3/V15 del pre-vuelo y los
        // re-evalúa con el informe: no hay doble conteo.
        { skipReportTextChecks: true, comparativeSnapshot: ppForAgents?.comparative ?? null },
      );
      if (!preflight.emittable) {
        onProgress?.({
          type: 'stage_progress',
          stage: 1,
          detail:
            `Pre-vuelo de emitibilidad: ${preflight.blockers.length} bloqueante(s) — ` +
            preflight.blockers.map((b) => b.code).join(', ') +
            '. El informe se marcará CON SALVEDADES.',
        });
      }
    } catch (err) {
      // El pre-vuelo nunca puede tumbar el pipeline: es una señal, no un paso.
      console.warn(
        '[financial-orchestrator] pre-vuelo de emitibilidad falló:',
        err instanceof Error ? err.message : err,
      );
    }
  }

  return {
    effectiveRawData,
    effectiveCompany,
    preprocessed,
    ppForAgents,
    bindingTotalsBlock,
    reportMode,
    eliteForNiif,
    eliteForStrategy,
    eliteForGovernance,
    adjustmentsApplicationDetail,
    appliedAdjustments,
    ancora,
    fiscalSnapshot,
    preflight,
  };
}

/**
 * Stage 1: NIIF Analyst (3-pass chunked). Emite los SSE
 * stage_start/stage_complete (stage=1) y delega los stage_progress por-pass
 * al `runNiifAnalyst` interno.
 *
 * Devuelve el `NiifAnalysisResult` + el `context` (para que el caller pueda
 * encadenarlo a Strategy/Governance sin re-correr Stage 0).
 */
export async function runNiifPhase(
  request: FinancialReportRequest,
  options: OrchestrateFinancialOptions = {},
): Promise<{
  niif: NiifAnalysisResult;
  /**
   * Âncora determinista, o `null` cuando no hay preprocesado que lo respalde
   * (pipeline-flujo-01): el sentinela de ceros nunca sale de este proceso.
   */
  ancora: NiifAncora | null;
  fiscalSnapshot: FiscalSnapshot | undefined;
  context: FinancialPipelineContext;
}> {
  const { language, instructions } = request;
  const { onProgress } = options;

  const context = await prepareFinancialContext(request, options);

  // Ola 2 — hechos narrativos del negocio como PROSA en <context> (no mueve números).
  const hechosEmpresa = await getHechosEmpresaBlock(
    options.workspaceId,
    context.effectiveCompany.fiscalPeriod,
    language,
    { excludedFactIds: options.excludedFactIds },
  );

  const stageLabel = 'Analista Contable NIIF — Procesando datos y construyendo estados financieros';
  const completeLabel = 'Estados financieros NIIF generados';

  onProgress?.({ type: 'stage_start', stage: 1, label: stageLabel });

  const niif = await runNiifAnalyst(
    context.effectiveRawData,
    context.effectiveCompany,
    language,
    instructions,
    context.bindingTotalsBlock,
    context.ppForAgents,
    onProgress,
    { ...context.eliteForNiif, hechosEmpresa },
    options.signal,
    context.reportMode,
  );

  if (!niifOutputMentionsBindingTotals(niif.fullContent, context.preprocessed)) {
    onProgress?.({
      type: 'stage_progress',
      stage: 1,
      detail:
        'Advertencia: el output NIIF no cita ninguno de los totales vinculantes pre-calculados. ' +
        'Los Agentes 2 y 3 recibiran igualmente los bindingTotals.',
    });
  }

  // ---------------------------------------------------------------------------
  // Periodo y columna comparativa del Balance, antes de validar nada.
  // ---------------------------------------------------------------------------
  // Periodo (pipeline-flujo-17): `company.fiscalPeriod`/`comparativePeriod` del
  // JSON los emitía el LLM sin validación, y el Excel los usa como rótulos y
  // para decidir si hay columna comparativa. Se fijan de forma determinista
  // desde el preprocesado (o, sin él, desde el intake) ANTES del validador:
  // E9 sólo cruza el comparativo cuando `comparativePeriod` no es null.
  //
  // Columna comparativa: el completado determinista del desglose (dentro del
  // analista) reemplaza la sección con la proyección del periodo actual y deja
  // `amountComparative` en null. Aquí se le pone al lado la proyección del año
  // anterior, que es la misma función sobre el otro snapshot. Va ANTES del
  // validador porque E9 cruza precisamente esa columna, y antes del sello
  // porque el re-render tiene que salir con la tabla ya completa. NIIF para las
  // PYMES §3.14.
  if (niif.json) {
    let json = niif.json;

    const alignment = alignReportCompanyPeriods(json, context.effectiveCompany, context.ppForAgents);
    if (alignment.changed.length > 0) {
      json = alignment.json;
      onProgress?.({
        type: 'stage_progress',
        stage: 1,
        detail:
          'Datos de la empresa y periodos del informe fijados desde el balance/intake: ' +
          alignment.changed.join('; ') + '.',
      });
    }

    const comparativeSnap = getComparativeSnapshot(context.preprocessed);
    const { json: conComparativo, filled } = fillComparativeBreakdownFromSnapshot(
      json,
      comparativeSnap ?? undefined,
    );
    if (filled.length > 0) {
      json = conComparativo;
      onProgress?.({
        type: 'stage_progress',
        stage: 1,
        detail:
          `Columna comparativa (${comparativeSnap?.period}) completada desde el balance ` +
          `preprocesado en: ${filled.join(', ')}.`,
      });
    }

    // Comparativo de saldos de apertura (ingesta-09, cross-dep de W3-A): no
    // hay P&G del periodo anterior. Las cifras de resultados que el modelo
    // copió "sólo por contrato" no se presentan como P&G comparativo: se
    // vacían (N/D) antes de validar y de renderizar, igual que en Excel y PDF.
    if (comparativeSnap?.saldosDeApertura === true && json.company.comparativePeriod !== null) {
      const is = json.incomeStatement;
      const hadPyg =
        is.grossProfitComparative !== null ||
        is.operatingProfitComparative !== null ||
        is.netIncomeComparative !== null ||
        is.oriComparative !== null ||
        is.lines.some((l) => l.amountComparative !== null);
      if (hadPyg) {
        json = {
          ...json,
          incomeStatement: {
            ...is,
            lines: is.lines.map((l) => ({ ...l, amountComparative: null })),
            grossProfitComparative: null,
            operatingProfitComparative: null,
            netIncomeComparative: null,
            oriComparative: null,
          },
        };
        onProgress?.({
          type: 'stage_progress',
          stage: 1,
          detail:
            `El comparativo ${json.company.comparativePeriod} es de saldos de apertura: el estado de ` +
            `resultados comparativo se presenta N/D.`,
        });
      }
    }

    // Rótulos deterministas (auditoría 2026-09-24, e2e-niif-09): grupos PUC con
    // el rótulo del catálogo, filas de apertura/cierre/resultado del ECP con el
    // periodo del informe y el calificativo del resultado según su signo.
    {
      const tipos = resolvePeriodoTipos(
        json.company.fiscalPeriod,
        json.company.comparativePeriod,
        getPrimarySnapshot(context.preprocessed),
        comparativeSnap,
      );
      const { json: rotulado, changed } = normalizeNiifStatementLabels(json, {
        primaryPeriodoTipo: tipos.primaryPeriodoTipo,
        language,
      });
      if (changed > 0) json = rotulado;
    }

    if (json !== niif.json) {
      const rerendered = toNiifAnalysisResult(json, { language });
      // El sello del analista vive en el CUERPO del Markdown, así que un
      // re-render lo borraría y dejaría un informe con salvedades sin la
      // portada que las declara. Se reconstruye desde la misma reconciliación
      // que lo produjo — es una función pura de ese veredicto.
      const sello = niif.reconciliation
        ? buildQualificationSeal(niif.reconciliation, language)
        : '';
      niif.json = json;
      niif.balanceSheet = sello ? `${sello}\n${rerendered.balanceSheet}` : rerendered.balanceSheet;
      niif.incomeStatement = rerendered.incomeStatement;
      niif.cashFlowStatement = rerendered.cashFlowStatement;
      niif.equityChangesStatement = rerendered.equityChangesStatement;
      niif.technicalNotes = rerendered.technicalNotes;
      niif.fullContent = sello ? `${sello}\n${rerendered.fullContent}` : rerendered.fullContent;
    }
  }

  // Wave 5 — 2026-05-14: validator JSON-strict (E1..E16) sobre el output del
  // NIIF Analyst.
  //
  // Auditoría 2026-08: hasta esta versión los errores del validador se emitían
  // como SSE `warning` y NADA más. La misma auditoría integral había verificado
  // que el cliente no registra handler para `warning`, así que E1..E15 —cruces
  // correctos, escritos y probados— morían en el navegador: un balance con la
  // ecuación patrimonial rota salía `clean = true`, sin sello y descargable.
  // Ahora los ERRORES entran al mismo veredicto que la reconciliación, que es
  // el único canal que el usuario no puede pasar por alto (el botón no está).
  // Los WARNINGS siguen siendo informativos por diseño: E5, E6, E13 y E15 son
  // señales de criterio, y bloquear un informe correcto es peor que señalarlo.
  if (niif.json) {
    const jsonValidation = validateNiifReportJson(
      niif.json,
      buildNiifValidatorOptions(context.preprocessed),
    );
    if (jsonValidation.warnings.length > 0) {
      onProgress?.({
        type: 'warning',
        warnings: jsonValidation.warnings.map(
          (w) => `[NIIF JSON validator soft-check] ${w}`,
        ),
      });
    }
    // E18 repite el cruce del EFE contra el determinista que el analista ya
    // pudo declarar en `reconciliation.cashFlowDiscrepancies` (y en su sello):
    // sólo se añaden las discrepancias que no estén ya declaradas.
    const declaredCashFlow = new Set(niif.reconciliation?.cashFlowDiscrepancies ?? []);
    const jsonErrors = jsonValidation.errors.filter(
      (e) => !(e.startsWith('E18. ') && declaredCashFlow.has(e.slice('E18. '.length))),
    );
    if (jsonErrors.length > 0) {
      onProgress?.({
        type: 'warning',
        warnings: jsonErrors.map((e) => `[NIIF JSON validator] ${e}`),
      });
      sellarConSalvedades(niif, jsonErrors, language);
    }

    // -------------------------------------------------------------------------
    // Invariantes del EFE — el mismo canal que el validador JSON.
    //
    // `checkCashFlowInvariants` comprueba las tres identidades del flujo con
    // tolerancia $0: Σ renglones == subtotal de sección, Σ subtotales ==
    // variación neta, y apertura + variación == cierre. Existía escrito y
    // probado SIN UN SOLO LLAMADOR — el mismo patrón que la auditoría integral
    // ya había nombrado como causa raíz, y que volvió a repetirse aquí.
    //
    // Lo que dejaba pasar, medido sobre un artefacto REAL de una corrida con
    // LLM (`.fase0-final2`): una sección de operación cuyos 8 renglones suman
    // $834.754.377,59 bajo un subtotal impreso de $2.421.190.071,93, y una
    // financiación con CERO renglones bajo −$1.570.997.737,30. Salía con 0
    // errores, sin sello y con la descarga habilitada.
    // -------------------------------------------------------------------------
    if (niif.json.cashFlow) {
      const efeViolations = checkCashFlowInvariants(niif.json.cashFlow);
      if (efeViolations.length > 0) {
        const mensajes = formatCashFlowViolations(efeViolations);
        onProgress?.({
          type: 'warning',
          warnings: mensajes.map((m) => `[EFE invariantes] ${m}`),
        });
        sellarConSalvedades(niif, mensajes, language);
      }
    }

    // Cifras citadas en las notas de los estados y en las notas técnicas
    // (I5-3): el Markdown, el PDF y el Excel las imprimen tal cual. Mismas
    // fuentes que el servidor (`serverNiifIntegrity`): paridad del sello.
    const narrative = checkNiifNarrative(
      niif.json,
      narrativeSourcesFromPreprocessed(context.ppForAgents, niif.json),
      language,
    );
    if (narrative.motivos.length > 0) {
      onProgress?.({
        type: 'warning',
        warnings: narrative.motivos.map((m) => `[Parte I — cifras en notas] ${m}`),
      });
      sellarProsaNiif(niif, narrative.motivos, language);
    }
  } else {
    // Sin `niif.json` no hay nada que cruzar y las E1..E9 no corren. Antes eso
    // pasaba en silencio: el informe salía 200 y con sello, indistinguible de
    // uno cuyas cifras SÍ se cruzaron contra el preprocesador a tolerancia $0.
    // La política de este bloque es que un fallo no rompe el pipeline pero
    // queda visible; que la validación no se haya ejecutado merece la misma
    // visibilidad — es la diferencia entre "cuadra" y "nadie lo comprobó".
    sellarConSalvedades(niif, [language === 'es'
      ? 'No hay cifras estructuradas: no se pudo verificar la integridad aritmética del informe.'
      : 'Structured figures are missing: report arithmetic integrity could not be verified.'
    ], language);
    onProgress?.({
      type: 'warning',
      warnings: [
        language === 'es'
          ? '[NIIF JSON validator E1..E9] No se ejecutó: el Analista NIIF no devolvió cifras estructuradas. Las cifras del informe NO se cruzaron contra el balance de origen.'
          : '[NIIF JSON validator E1..E9] Did not run: the NIIF Analyst returned no structured figures. The report figures were NOT cross-checked against the source trial balance.',
      ],
    });
  }

  // ---------------------------------------------------------------------------
  // Los bloqueantes del pre-vuelo entran al MISMO veredicto que la
  // reconciliación, para que el artefacto tenga una sola verdad.
  // ---------------------------------------------------------------------------
  // Un balance con libros no cerrados (V12) o sin causación de impuesto (V11)
  // produce estados financieros que cuadran y aun así no son firmables. Antes
  // esa señal moría en el gate del camino legacy; ahora sella el entregable por
  // el mismo canal que el descuadre de renglones.
  //
  // El pre-vuelo corre sin texto de informe. Los checks que dependen de ese
  // texto (V15) o del periodo comparativo (V3 sobre el EFE determinista) se
  // evalúan AQUÍ, con el informe del analista y los dos snapshots, y reemplazan
  // cualquier resultado de esos códigos que el pre-vuelo hubiera producido
  // sobre un texto vacío (pipeline-flujo-02, recalculo-11).
  const gateMessages = collectNiifGateMessages(niif, context, language);
  if (gateMessages.length > 0) {
    niif.reconciliation = markReconciliationQualified(niif.reconciliation);
    const blockerSeal = [
      language === 'es'
        ? '> ## REPORTE CON SALVEDADES — GATE DE EMISIÓN'
        : '> ## REPORT WITH QUALIFICATIONS — ISSUANCE GATE',
      '>',
      ...gateMessages.map((m) => `> - ${m}`),
      '',
    ].join('\n');
    // Sólo si el analista no puso ya su propio sello, para no duplicar portada.
    if (!niif.fullContent.startsWith('> ## REPORT')) {
      niif.fullContent = `${blockerSeal}\n${niif.fullContent}`;
      niif.balanceSheet = `${blockerSeal}\n${niif.balanceSheet}`;
    } else {
      niif.fullContent = `${blockerSeal}\n${niif.fullContent}`;
    }
  }

  onProgress?.({ type: 'stage_complete', stage: 1, label: completeLabel });

  return {
    niif,
    // Sin preprocesado `context.ancora` es el sentinela de ceros de
    // `buildNiifAncora`: emitirlo convertía "no hay dato" en un balance de $0
    // con Score NIIF 80/100 en las cuatro áreas. Se emite `null` (N/D).
    ancora: ancoraOrNull(context.ancora),
    fiscalSnapshot: context.fiscalSnapshot,
    context,
  };
}

/**
 * Bloqueantes del gate de emisión para la fase NIIF: los del pre-vuelo de
 * Stage 0 más los que sólo pueden evaluarse con el informe del analista y los
 * dos snapshots.
 *
 * - V15 (declaración de impracticabilidad) sobre `niif.fullContent`: en el
 *   pre-vuelo no hay texto y evaluarla sobre '' sellaba todo balance de un
 *   solo periodo.
 * - V3 sobre el EFE determinista (`buildDeterministicCashFlow`), nunca sobre el
 *   EFE del curator R2.
 * - Periodo del intake ≠ periodo del balance.
 */
function collectNiifGateMessages(
  niif: NiifAnalysisResult,
  context: FinancialPipelineContext,
  language: 'es' | 'en',
): string[] {
  const deferred = new Set(['V3', 'V15']);
  const messages = (context.preflight?.blockers ?? [])
    .filter((b) => !deferred.has(b.code))
    .map((b) => b.message);

  const pp = context.ppForAgents;
  if (pp?.primary) {
    const v3 = checkDeterministicCashFlowV3(pp.primary, pp.comparative);
    if (v3) messages.push(v3.message);
    const v15 = checkComparativosImpracticablesDeclaration(
      niif.fullContent,
      { comparativos_impracticables: pp.comparativos_impracticables },
      pp.primary.period,
    );
    if (v15) messages.push(v15.message);
  }

  const period = periodMismatchMessage(context.effectiveCompany, pp, language);
  if (period) messages.push(period);
  return messages;
}

/**
 * Input para `runStrategyPhase` / `runGovernancePhase` cuando el caller ya
 * ejecuto Stage 0 + NIIF (el caso normal de los endpoints separados).
 *
 * El caller envia las cifras pre-calculadas (`bindingTotalsBlock`,
 * `preprocessed`) + el output del agente anterior. Asi cada endpoint es
 * stateless y la red no carga con re-procesos.
 */
export interface PhaseHandoffInput {
  /** Output del NIIF Analyst (Phase 1). */
  niifResult: NiifAnalysisResult;
  /** Bloque Markdown TOTALES VINCULANTES (pre-calculado por phase 1). */
  bindingTotals: string;
  /** PreprocessedBalance completo (forma del nuevo contrato T1). */
  preprocessed?: PreprocessedBalance;
  /** Metadata de la empresa (con `comparativePeriod` ya hidratado). */
  company: CompanyInfo;
  /** Idioma del reporte. */
  language: 'es' | 'en';
  /** Instrucciones adicionales del usuario. */
  instructions?: string;
  /** Contexto Elite — pasado opcionalmente (default: undefined → comportamiento legacy). */
  elite?: {
    comparativosImpracticables?: boolean;
    actividadInferida?: { sectorCIIU: string; descripcion: string; evidencia?: string };
    /** Bloque <hechos_empresa> pre-renderizado (Ola 2). '' o undefined = no se inyecta. */
    hechosEmpresa?: string | null;
    /**
     * Variables macro con valor, vigencia y fuente (valoracion-18). `undefined`
     * = Estrategia las pide al servicio macro; `null` = sin dato (bloque
     * <macro_vigente> en N/D).
     */
    macro?: MacroSnapshot | null;
  };
  /**
   * Modo del reporte v8.1 §2 — pre-derivado en `prepareFinancialContext`.
   * Default `'COMPARATIVO_COMPLETO'` cuando el endpoint legacy no lo provee.
   * F5/F6 leen este campo desde sus respectivos prompt builders.
   */
  reportMode?: ReportMode;
}

/**
 * Modo del reporte para Estrategia y Gobierno: el MISMO que el NIIF.
 *
 * Con preprocesado se deriva siempre en servidor (`deriveReportMode`, la
 * función que usa `prepareFinancialContext`); el valor del caller sólo cuenta
 * cuando no hay balance. Los endpoints partidos no enviaban `reportMode` y un
 * balance de un solo periodo (LINEA_BASE en el NIIF y el HTML) corría Estrategia
 * y Gobierno en 'COMPARATIVO_COMPLETO' (pipeline-flujo-11).
 */
function resolvePhaseReportMode(
  preprocessed: PreprocessedBalance | undefined,
  requested: ReportMode | undefined,
): ReportMode | undefined {
  return preprocessed ? deriveReportMode(preprocessed) : requested;
}

/**
 * Espera máxima por el servicio macro antes de correr Estrategia con
 * <macro_vigente> en N/D. El servicio responde desde su caché (24 h) en el caso
 * normal; una consulta en frío que tarde más sigue en segundo plano y deja el
 * dato persistido para la próxima corrida.
 */
const STRATEGY_MACRO_TIMEOUT_MS = 5_000;

/** Techo de una fase, o la cancelación del cliente si llega antes. */
function withPhaseTimeout(signal: AbortSignal | undefined): AbortSignal {
  const timeout = AbortSignal.timeout(720_000);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

/**
 * Stage 2: Strategy Director. Consume el NIIF + bindingTotals y produce KPIs.
 * Emite SSE stage_start/stage_complete (stage=2).
 */
export async function runStrategyPhase(
  input: PhaseHandoffInput,
  options: Pick<OrchestrateFinancialOptions, 'onProgress' | 'signal'> & {
    /**
     * Fuente del snapshot macro cuando el caller no lo entrega en
     * `elite.macro`. Default: el servicio macro (`getMacroSnapshotForPrompts`
     * con espera máxima `STRATEGY_MACRO_TIMEOUT_MS`; nunca lanza: ante error
     * o demora devuelve null → N/D).
     */
    resolveMacro?: () => Promise<MacroSnapshot | null>;
  } = {},
): Promise<QualifiedStrategicAnalysisResult> {
  const { niifResult, bindingTotals, preprocessed, company, language, instructions, elite, reportMode } = input;
  const { onProgress } = options;

  const stageLabel = 'Director de Estrategia — Analizando KPIs y proyecciones';
  const completeLabel = 'Dashboard ejecutivo y proyecciones completados';

  onProgress?.({ type: 'stage_start', stage: 2, label: stageLabel });

  // valoracion-18: inflación, tasa de política y TRM con valor, vigencia y
  // fuente por campo para <macro_vigente>. Sin dato verificado → N/D.
  const resolveMacro =
    options.resolveMacro ?? (() => getMacroSnapshotForPrompts(STRATEGY_MACRO_TIMEOUT_MS));
  const macro = elite?.macro !== undefined ? elite.macro : await resolveMacro().catch(() => null);

  const strategy = await runStrategyDirector(
    niifResult,
    company,
    language,
    instructions,
    bindingTotals,
    preprocessed,
    onProgress,
    { ...elite, macro },
    withPhaseTimeout(options.signal),
    resolvePhaseReportMode(preprocessed, reportMode),
  );

  // Validación determinista post-LLM (pipeline-flujo-05): el JSON del Director
  // de Estrategia salía tal cual. Se cruza con tolerancia exacta todo lo que
  // tiene ancla (rubros del dashboard, KPIs precalculados, DuPont, gate de
  // liquidez) y se declara lo que no la tiene.
  const qualified = qualifyStrategyResult(
    strategy,
    strategyAnchorSources(preprocessed, niifResult.json),
    language,
    onProgress,
  );

  onProgress?.({ type: 'stage_complete', stage: 2, label: completeLabel });

  return qualified;
}

/**
 * Sella la Parte II cuando alguna cifra anclada no coincide y deja constancia
 * de lo que no pudo verificarse. El veredicto viaja en
 * `strategyQualifications` (análogo a `actaQualifications`); el sello va en el
 * cuerpo porque un evento SSE `warning` no llega al entregable.
 */
function qualifyStrategyResult(
  strategy: StrategicAnalysisResult,
  sources: StrategyAnchorSources,
  language: 'es' | 'en',
  onProgress: ((event: FinancialProgressEvent) => void) | undefined,
): QualifiedStrategicAnalysisResult {
  const es = language === 'es';
  let qualifications: StrategyQualifications;
  let verifiedCount = 0;
  if (!strategy.json) {
    qualifications = {
      clean: false,
      motivos: [
        es
          ? 'El Director de Estrategia no devolvió cifras estructuradas: la Parte II no pudo verificarse contra el balance.'
          : 'The Strategy Director returned no structured figures: Part II could not be verified against the trial balance.',
      ],
      noVerificables: [],
    };
  } else {
    const check = reconcileStrategyAnchors(strategy.json, sources, language);
    verifiedCount = check.verifiedCount;
    qualifications = {
      clean: check.deviations.length === 0,
      motivos: check.deviations,
      noVerificables: check.unverifiable,
    };
  }

  if (!qualifications.clean) {
    onProgress?.({
      type: 'warning',
      warnings: qualifications.motivos.map((m) => `[Estrategia — anclas] ${m}`),
    });
    // Mismo texto que el re-render del servidor (part-markdown.ts, I5-7).
    const seal = buildStrategyQualificationSeal(qualifications.motivos, language);
    strategy.kpiDashboard = `${seal}\n${strategy.kpiDashboard}`;
    strategy.fullContent = `${seal}\n${strategy.fullContent}`;
  }

  if (qualifications.noVerificables.length > 0) {
    const note = buildStrategyVerificationNote(verifiedCount, qualifications.noVerificables, language);
    strategy.fullContent = `${strategy.fullContent}\n${note}`;
  }

  return Object.assign(strategy, { strategyQualifications: qualifications });
}

/**
 * Input adicional para Governance: ademas de NIIF requiere StrategyResult.
 */
export interface GovernancePhaseInput extends PhaseHandoffInput {
  /** Output del Strategy Director (Phase 2). */
  strategyResult: StrategicAnalysisResult;
}

/**
 * Stage 3: Governance Specialist. Consume NIIF + Strategy y produce notas +
 * acta. Emite SSE stage_start/stage_complete (stage=3).
 */
export async function runGovernancePhase(
  input: GovernancePhaseInput,
  options: Pick<OrchestrateFinancialOptions, 'onProgress' | 'signal'> = {},
): Promise<GovernanceResult> {
  const {
    niifResult,
    strategyResult,
    bindingTotals,
    preprocessed,
    company,
    language,
    instructions,
    elite,
    reportMode,
  } = input;
  const { onProgress } = options;

  const stageLabel = 'Especialista en Gobierno Corporativo — Redactando documentos legales';
  const completeLabel = 'Notas contables y acta de asamblea redactadas';

  onProgress?.({ type: 'stage_start', stage: 3, label: stageLabel });

  const governance = await runGovernanceSpecialist(
    niifResult,
    strategyResult,
    company,
    language,
    instructions,
    bindingTotals,
    preprocessed,
    onProgress,
    elite,
    withPhaseTimeout(options.signal),
    resolvePhaseReportMode(preprocessed, reportMode),
  );

  // -------------------------------------------------------------------------
  // Reconciliación determinista del acta.
  //
  // El acta es el documento que se FIRMA, se inscribe en Cámara de Comercio y
  // reparte dinero — y hasta ahora toda su aritmética la autoraba el modelo sin
  // un solo cruce. Medido por la auditoría 2026-08: reserva legal calculada
  // sobre el patrimonio en vez de la utilidad ($222.343.999,15 vs
  // $222.849.678,97) y capitalización deslizada de 40% a 4% ($89.139.871,58 vs
  // $891.398.715,89 — $802.258.844,31 de error) salían con `ok: true`,
  // `emittable: true`, cero blockers y descarga habilitada.
  //
  // `buildActaExpectedArithmetic` es la MISMA función que alimentó el bloque
  // vinculante del prompt: reconciliamos contra lo que se le pidió al modelo,
  // no contra una segunda derivación que podría divergir.
  // -------------------------------------------------------------------------
  const actaEsperada = buildActaExpectedArithmetic(company, preprocessed);
  const acta = governance.json?.shareholderMinutes;
  if (actaEsperada && acta) {
    const desviaciones = reconcileActaArithmetic(
      {
        netIncomeCop: acta.resultDistribution?.netIncomeCop ?? null,
        distributionApplies: acta.resultDistribution?.applies ?? false,
        distributionLines: (acta.resultDistribution?.lines ?? []).map((l) => ({
          label: l.label,
          amountCop: l.amountCop,
        })),
        capitalizationApplies: acta.capitalizationProposal?.applies ?? false,
        capitalizationBaseCop: acta.capitalizationProposal?.retainedEarningsBaseCop ?? null,
        capitalizationAmountCop: acta.capitalizationProposal?.capitalizationAmountCop ?? null,
      },
      actaEsperada,
    );

    if (desviaciones.length > 0) {
      const motivos = describeActaQualifications(desviaciones);
      onProgress?.({
        type: 'warning',
        warnings: motivos.map((m) => `[Acta — reconciliación] ${m}`),
      });
      governance.actaQualifications = { clean: false, motivos };

      // El sello va en el cuerpo del acta además de en el flag: un evento SSE
      // `warning` muere en el navegador sin handler (verificado por la auditoría
      // integral), así que la señal tiene que viajar en el texto que se lee.
      // Mismo texto que el re-render del servidor (part-markdown.ts, I5-7).
      const seal = actaArithmeticSeal(motivos, true, language);
      governance.shareholderMinutes = `${seal}\n${governance.shareholderMinutes}`;
      governance.fullContent = `${seal}\n${governance.fullContent}`;
    } else {
      governance.actaQualifications = { clean: true, motivos: [] };
    }
  } else if (!actaEsperada && acta) {
    // -----------------------------------------------------------------------
    // Sin aritmética esperada (no llegó el preprocesado: reanudación tras
    // recarga, flujo de carga sin preprocesado) el prompt pide applies=false,
    // pero nada lo verificaba: si el modelo repartía reserva legal, saldo
    // distribuible o capitalización, el acta salía sin salvedad y exportable
    // (pipeline-flujo-03). Una cifra de destinación sin ancla no se firma.
    // -----------------------------------------------------------------------
    const motivos = describeUnanchoredActaFigures(acta, language);
    if (motivos.length > 0) {
      onProgress?.({
        type: 'warning',
        warnings: motivos.map((m) => `[Acta — sin ancla] ${m}`),
      });
      governance.actaQualifications = { clean: false, motivos };
      const seal = actaArithmeticSeal(motivos, false, language);
      governance.shareholderMinutes = `${seal}\n${governance.shareholderMinutes}`;
      governance.fullContent = `${seal}\n${governance.fullContent}`;
    }
  }

  // Cifras citadas en la prosa de las notas y del acta (pendiente #2 de la
  // auditoría integral 2026-09-24): la aritmética de arriba sólo cruza los
  // campos estructurados; un "dividendo de $X" o "utilidad neta de $Y" en el
  // desarrollo de los puntos o en una nota se contrasta aquí con el balance,
  // el JSON NIIF y la MISMA aritmética del acta.
  if (governance.json) {
    const narrative = checkGovernanceNarrative(
      governance.json,
      narrativeSourcesFromPreprocessed(preprocessed, niifResult.json ?? null, { acta: actaEsperada }),
      language,
    );
    if (narrative.motivos.length > 0) {
      onProgress?.({
        type: 'warning',
        warnings: narrative.motivos.map((m) => `[Parte III — cifras en prosa] ${m}`),
      });
      sealGovernanceNarrative(governance, narrative, language);
    }
  }

  onProgress?.({ type: 'stage_complete', stage: 3, label: completeLabel });

  return governance;
}

/**
 * Cifras de destinación del acta que no tienen aritmética determinista contra
 * la cual reconciliarse (pipeline-flujo-03). Vacío cuando el acta no propone
 * reparto, reservas ni capitalización con monto.
 */
function describeUnanchoredActaFigures(
  acta: NonNullable<GovernanceResult['json']>['shareholderMinutes'],
  language: 'es' | 'en',
): string[] {
  const isMoney = (v: unknown): v is string => typeof v === 'string' && /^-?\d+$/.test(v);
  const nonZero = (v: unknown) => isMoney(v) && parseMoneyCop(v) !== BigInt(0);
  const out: string[] = [];

  const distribution = acta.resultDistribution;
  const linesWithAmount = (distribution?.lines ?? []).filter((l) => nonZero(l?.amountCop));
  if (distribution?.applies === true || linesWithAmount.length > 0) {
    out.push(
      language === 'es'
        ? `El acta propone una destinación de utilidades (${linesWithAmount.length} renglón(es) con monto) ` +
            'sin aritmética determinista verificable: el balance preprocesado no llegó a esta fase. ' +
            'Regenere el informe con el balance antes de firmar.'
        : `The minutes propose a profit allocation (${linesWithAmount.length} line(s) with amounts) ` +
            'without verifiable deterministic arithmetic: the preprocessed trial balance did not reach ' +
            'this phase. Regenerate the report with the trial balance before signing.',
    );
  }

  const capitalization = acta.capitalizationProposal;
  if (capitalization?.applies === true || nonZero(capitalization?.capitalizationAmountCop)) {
    out.push(
      language === 'es'
        ? 'El acta propone una capitalización sin aritmética determinista verificable sobre la ' +
            'utilidad del ejercicio.'
        : 'The minutes propose a capitalization without verifiable deterministic arithmetic over ' +
            'the period result.',
    );
  }
  return out;
}

// ---------------------------------------------------------------------------
// Main entry point (legacy — composer secuencial)
// ---------------------------------------------------------------------------

/**
 * @deprecated Usa los 3 sub-orchestrators (`runNiifPhase`, `runStrategyPhase`,
 * `runGovernancePhase`) detras de los endpoints `/api/financial-report/{niif,
 * strategy,governance}` cuando necesites controlar latencia por fase. Esta
 * funcion sigue corriendo el pipeline completo en una sola request — utilizada
 * por `/api/financial-report` (legacy) y `/api/financial-report/export`.
 *
 * Sequential flow with SSE progress events:
 * 0. Preprocess raw data (idempotent) -> binding totals
 * 1. NIIF Analyst processes raw data -> 4 financial statements
 * 2. Strategy Director interprets statements -> KPIs, projections, recommendations
 * 3. Governance Specialist produces legal docs -> notes + assembly minutes
 * 4. Orchestrator consolidates everything -> post-render validation
 */
export async function orchestrateFinancialReport(
  request: FinancialReportRequest,
  options: OrchestrateFinancialOptions = {},
): Promise<FinancialReport> {
  const { language, instructions } = request;
  const { onProgress } = options;

  // ---------------------------------------------------------------------------
  // Stage 0 + 1: prepareFinancialContext + NIIF Analyst (chunked 3 passes).
  // El sub-orchestrator `runNiifPhase` corre el preprocesado, el gate de
  // validacion, construye los bindingTotals + elite ctx, y luego ejecuta el
  // Analista NIIF emitiendo los SSE stage_start/stage_complete (stage=1).
  // ---------------------------------------------------------------------------
  const niifPhase = await runNiifPhase(request, options);
  const niifResult = niifPhase.niif;
  const ctx = niifPhase.context;

  // ---------------------------------------------------------------------------
  // Stage 2: Strategy Director — consume el output NIIF + bindingTotals.
  // ---------------------------------------------------------------------------
  const strategyResult = await runStrategyPhase(
    {
      niifResult,
      bindingTotals: ctx.bindingTotalsBlock,
      preprocessed: ctx.ppForAgents,
      company: ctx.effectiveCompany,
      language,
      instructions,
      elite: ctx.eliteForStrategy,
      reportMode: ctx.reportMode,
    },
    { onProgress },
  );

  // ---------------------------------------------------------------------------
  // Stage 3: Governance Specialist — consume NIIF + Strategy.
  // ---------------------------------------------------------------------------
  const governanceResult = await runGovernancePhase(
    {
      niifResult,
      strategyResult,
      bindingTotals: ctx.bindingTotalsBlock,
      preprocessed: ctx.ppForAgents,
      company: ctx.effectiveCompany,
      language,
      instructions,
      elite: ctx.eliteForGovernance,
      reportMode: ctx.reportMode,
    },
    { onProgress },
  );

  // Acceso conveniente a los campos del context para Stage 4 (consolidation +
  // validation + emittability gate).
  const {
    effectiveCompany,
    effectiveRawData,
    preprocessed,
    adjustmentsApplicationDetail,
    appliedAdjustments,
  } = ctx;

  // ---------------------------------------------------------------------------
  // Stage 4: Consolidation + post-render validation
  // ---------------------------------------------------------------------------
  onProgress?.({
    type: 'stage_start',
    stage: 4,
    label: 'Consolidando reporte maestro',
  });

  let consolidatedReport = buildConsolidatedReport(
    effectiveCompany,
    niifResult.fullContent,
    strategyResult.fullContent,
    governanceResult.fullContent,
    language,
  );

  // -------------------------------------------------------------------------
  // Phase 2: si hubo ajustes aplicados via Doctor de Datos, agregamos una
  // seccion al final del reporte que documenta cada uno (id corto, cuenta,
  // monto, razon). Esto deja una traza auditable en el reporte final.
  // -------------------------------------------------------------------------
  if (adjustmentsApplicationDetail && appliedAdjustments.length > 0) {
    consolidatedReport +=
      '\n\n' +
      buildAdjustmentsAuditSection(
        appliedAdjustments,
        adjustmentsApplicationDetail.affected,
        language,
      );
  }

  // CHECK 4 (Seccion 0.7): coherencia utilidad acta vs P&L.
  // Autocorrige el acta si difieren y agrega la nota tecnica al pie del reporte.
  const check4Note = applyCheck4ActaVsPL(niifResult, governanceResult, onProgress);
  if (check4Note) {
    consolidatedReport += `\n\n> ${check4Note}`;
  }

  // Validator: placeholders + secciones + sanity numerica + ecuacion patrimonial.
  // Multiperiodo: pasamos los totales del periodo actual como anclas primarias
  // y los totales del comparativo (si existe) como anclas secundarias para
  // que el validator pueda verificar tambien las cifras del periodo anterior.
  const primarySnapshotForValidator = getPrimarySnapshot(preprocessed);
  const comparativeSnapshotForValidator = getComparativeSnapshot(preprocessed);
  const controlTotals = deriveControlTotalsFromSnapshot(primarySnapshotForValidator);
  const comparativeControlTotals = deriveControlTotalsFromSnapshot(
    comparativeSnapshotForValidator,
  );
  const validation = validateConsolidatedReport(consolidatedReport, controlTotals, {
    comparativeTotals: comparativeControlTotals,
    primaryPeriod: primarySnapshotForValidator?.period,
    comparativePeriod: comparativeSnapshotForValidator?.period,
  });

  // ---------------------------------------------------------------------------
  // Override del usuario (provisional): si esta activo y la validacion fallo,
  // NO lanzamos. Convertimos los `errors` en `warnings` para la UI y
  // anteponemos un watermark BORRADOR al reporte final.
  // ---------------------------------------------------------------------------
  const provisional = options.provisional;
  if (provisional?.active && !validation.ok) {
    onProgress?.({
      type: 'warning',
      warnings: [...validation.errors, ...validation.warnings],
    });
    consolidatedReport =
      buildProvisionalWatermark(provisional.reason, validation.errors, language) +
      '\n\n' +
      consolidatedReport;
  }

  const report: FinancialReport = {
    company: effectiveCompany,
    niifAnalysis: niifResult,
    strategicAnalysis: strategyResult,
    governance: governanceResult,
    consolidatedReport,
    generatedAt: new Date().toISOString(),
    validation,
    // Capa El Escudo (Capa 5) — propaga el snapshot al reporte consolidado para
    // que el pipeline legacy / `/export` también auto-pueblen El Escudo.
    fiscalSnapshot: niifPhase.fiscalSnapshot,
  };

  // -------------------------------------------------------------------------
  // Pulido NIIF PYME Grupo 2 — gate `auditReportEmittable` (V1..V12).
  // Si CUALQUIER blocker aparece, el reporte se etiqueta como "no-emitible"
  // y el endpoint debe devolver la lista de blockers + ajustes sugeridos al
  // cliente, NO los EEFF aparentes.
  // -------------------------------------------------------------------------
  // Extraer metadata directamente del rawData (idempotente, determinista).
  // Si el upload route ya la inyectó en `preprocessed.extractedCompanyMetadata`
  // la preferimos; si no, la extraemos aquí.
  const extractedMeta =
    getExtractedMetadataFromPreprocessed(preprocessed) ??
    extractCompanyMetadata(effectiveRawData ?? '');
  const auditCompanyContext: AuditCompanyContext = {
    razonSocialFromFile: extractedMeta?.razonSocialFromFile ?? null,
    nitFromFile: extractedMeta?.nitFromFile ?? null,
    nit: effectiveCompany.nit ?? null,
    niifGroup: effectiveCompany.niifGroup ?? 2,
    tipoSocietario: normalizeTipoSocietario(effectiveCompany.entityType),
    estatutosRequierenReservaLegal: getEstatutosFlag(effectiveCompany),
    // auditoria-calidad-31: con Régimen Simple V10 (TTD) no se exige.
    regimenTributario: regimenTributarioParaGate(effectiveCompany),
  };

  const primarySnapshotForGate = getPrimarySnapshot(preprocessed);
  if (primarySnapshotForGate) {
    // `preprocessed` está tipado como `unknown` para mantener el contrato
    // desacoplado del shape exacto del preprocesador. Cast defensivo para
    // pasar los campos del Pulido NIIF PYME Grupo 2 que V14/V15 leen.
    const eliteCtx = preprocessed as {
      comparativos_impracticables?: boolean;
      actividadInferida?: import('@/lib/preprocessing/trial-balance').ActividadInferida;
      reclasificacionesNoCompensacion?: import('@/lib/preprocessing/trial-balance').ReclasificacionNoCompensacion[];
    };
    const emittableResult = auditReportEmittable(
      report,
      primarySnapshotForGate,
      auditCompanyContext,
      {
        comparativos_impracticables: eliteCtx?.comparativos_impracticables,
        actividadInferida: eliteCtx?.actividadInferida,
        reclasificacionesNoCompensacion: eliteCtx?.reclasificacionesNoCompensacion,
      },
      // V3 sobre el EFE determinista (recalculo-11): requiere el comparativo.
      { comparativeSnapshot: getComparativeSnapshot(preprocessed) },
    );
    report.emittability = {
      kind: emittableResult.emittable ? 'emittable' : 'no-emitible',
      blockers: emittableResult.blockers.map((b) => ({
        code: b.code,
        message: b.message,
        detail: b.detail,
      })),
      suggestedAdjustments: emittableResult.suggestedAdjustments,
    };

    if (!emittableResult.emittable) {
      onProgress?.({
        type: 'warning',
        warnings: [
          'Informe NO emitible — gate auditReportEmittable bloqueó la emisión.',
          ...emittableResult.blockers.map((b) => b.message),
        ],
      });
    }
  }

  onProgress?.({
    type: 'stage_complete',
    stage: 4,
    label: 'Reporte consolidado listo',
  });

  if (!validation.ok && !provisional?.active) {
    // Seccion 0.4: clasificar cada error antes de decidir si bloquear.
    // TIPO B (validacion contable): emitir como alerta visible, no lanzar.
    // TIPO D (critico) o cualquier otro: lanzar como antes.
    const { hasD, hasNonB } = classifyValidationErrors(validation.errors);
    if (!hasD && !hasNonB) {
      // Todos los errores son TIPO B — continuar con alerta visible.
      const note = formatErrorAsUserNote({
        tier: 'B',
        step: 'validacion contable post-render',
        service: 'validador determinista',
      });
      onProgress?.({
        type: 'warning',
        warnings: [note, ...validation.errors],
      });
    } else {
      const errMsg = 'Validacion fallida: ' + validation.errors.join('; ');
      onProgress?.({ type: 'error', message: errMsg });
      throw new Error(errMsg);
    }
  }

  if (validation.warnings.length > 0) {
    onProgress?.({
      type: 'stage_progress',
      stage: 4,
      detail: 'Advertencias: ' + validation.warnings.slice(0, 3).join(' | '),
    });
  }

  onProgress?.({ type: 'done' });

  return report;
}

// ---------------------------------------------------------------------------
// Seccion 0.4 — clasificacion de errores de validacion para la regla BORRADOR
// ---------------------------------------------------------------------------

/**
 * Itera los strings de error del validator y los clasifica segun la doctrina
 * de la Seccion 0.2. Usa `isAccountingValidationError` (TIPO B) como detector
 * primario; cualquier error que no sea B se trata como potencialmente critico.
 *
 * `hasD` — true si al menos un error es critico (bloquea entrega).
 * `hasNonB` — true si al menos un error no es TIPO B (tampoco critico pero
 *   tampoco contable — se bloquea por precausion).
 */
function classifyValidationErrors(errors: string[]): { hasD: boolean; hasNonB: boolean } {
  let hasD = false;
  let hasNonB = false;
  for (const msg of errors) {
    const syntheticErr = new Error(msg);
    const classified = classifyError(syntheticErr);
    if (classified.tier === 'D') { hasD = true; break; }
    if (classified.tier !== 'B') { hasNonB = true; }
  }
  return { hasD, hasNonB };
}

// ---------------------------------------------------------------------------
// CHECK 4 — coherencia entre utilidad del Acta y utilidad del P&L
// ---------------------------------------------------------------------------

/**
 * Verifica que la utilidad del acta de asamblea coincida con la utilidad del
 * P&L (netIncomePrimary). Si difieren mas de 1 centavo, devuelve una nota
 * tecnica para el footer que DECLARA la divergencia citando ambas cifras y
 * establece que prevalece la cifra vinculante del P&L. Segun Seccion 0.7
 * CHECK 4.
 *
 * NOTA: este check NO muta el JSON del acta — la nota debe describir la
 * divergencia detectada, nunca afirmar que el acta fue corregida.
 *
 * Devuelve `null` si faltan los JSON estructurados (feature no disponible) o
 * si ya coinciden dentro de la tolerancia.
 */
function applyCheck4ActaVsPL(
  niifResult: NiifAnalysisResult,
  governanceResult: GovernanceResult,
  onProgress: ((event: FinancialProgressEvent) => void) | undefined,
): string | null {
  const niifJson = niifResult.json;
  const govJson = governanceResult.json;
  if (!niifJson || !govJson) return null;

  const plNetIncome = niifJson.incomeStatement.netIncomePrimary;
  const actaNetIncome = govJson.shareholderMinutes.resultDistribution.netIncomeCop;
  if (!plNetIncome || !actaNetIncome) return null;

  if (moneyCopEquals(plNetIncome, actaNetIncome, BigInt(1))) return null;

  const formattedPl = formatCopFromCents(parseMoneyCop(plNetIncome));
  const formattedActa = formatCopFromCents(parseMoneyCop(actaNetIncome));
  // Honestidad del reporte: este check NO reescribe el acta, asi que la nota
  // declara la divergencia detectada y cual cifra prevalece — nunca afirma
  // una correccion que no ocurrio.
  const note =
    `Nota técnica: Se detectó divergencia entre la utilidad reportada en el acta ` +
    `de asamblea (${formattedActa}) y la utilidad del Estado de Resultados ` +
    `(${formattedPl}). Para efectos de este informe prevalece la cifra vinculante ` +
    `del P&L (${formattedPl}); el texto del acta no fue modificado.`;

  const warningMsg = formatErrorAsUserNote({
    tier: 'B',
    step: 'verificacion CHECK 4 (utilidad acta vs P&L)',
    fallbackUsed:
      `divergencia declarada en nota tecnica — acta reporta ${formattedActa}, ` +
      `prevalece la utilidad del P&L (${formattedPl})`,
  });
  onProgress?.({ type: 'warning', warnings: [warningMsg] });

  return note;
}

// ---------------------------------------------------------------------------
// Helpers para el gate auditReportEmittable
// ---------------------------------------------------------------------------

function getExtractedMetadataFromPreprocessed(
  preprocessed: unknown,
): ExtractedCompanyMetadata | null {
  if (!preprocessed || typeof preprocessed !== 'object') return null;
  const pp = preprocessed as { extractedCompanyMetadata?: ExtractedCompanyMetadata };
  return pp.extractedCompanyMetadata ?? null;
}

/**
 * Tipo societario para el gate: la misma función que el consolidado partido
 * (`normalizeTipoSocietarioParaGate`, que delega en el normalizador del acta),
 * para que ningún camino lea un tipo distinto (prompts-normativa-08).
 */
function normalizeTipoSocietario(
  raw: string | undefined,
): AuditCompanyContext['tipoSocietario'] {
  return normalizeTipoSocietarioParaGate(raw);
}

function getEstatutosFlag(
  company: FinancialReportRequest['company'],
): boolean | undefined {
  // El intake puede inyectar este flag; si no está, es `undefined` (tri-state).
  const c = company as unknown as { estatutosRequierenReservaLegal?: boolean };
  return typeof c.estatutosRequierenReservaLegal === 'boolean'
    ? c.estatutosRequierenReservaLegal
    : undefined;
}

// ---------------------------------------------------------------------------
// extractCompanyMetadata adapter — el upload route puede inyectar la metadata
// extraída del Excel en `preprocessed.extractedCompanyMetadata`. Re-exportamos
// la utility deterministic para callers que no usen el upload route.
// ---------------------------------------------------------------------------
export { extractCompanyMetadata };

// ---------------------------------------------------------------------------
// Build the final consolidated Markdown report
// ---------------------------------------------------------------------------

/**
 * Markdown del consolidado legacy. Delega en el módulo compartido con el
 * camino partido (`/api/financial-report/consolidate` y PipelineWorkspace)
 * para que ambos caminos no deriven (pipeline-flujo-16).
 */
function buildConsolidatedReport(
  company: FinancialReportRequest['company'],
  niifContent: string,
  strategyContent: string,
  governanceContent: string,
  language: 'es' | 'en',
): string {
  return buildConsolidatedReportMarkdown(
    company,
    niifContent,
    strategyContent,
    governanceContent,
    language,
  );
}

// ---------------------------------------------------------------------------
// Provisional watermark — se prepende al reporte cuando el usuario activa el
// override desde el repair chat ("El Doctor de Datos"). Bilingue: respeta
// `language`. Lista los errores de validacion para que quede explicito por
// que el reporte va marcado como borrador.
// ---------------------------------------------------------------------------

export function buildProvisionalWatermark(
  reason: string,
  errors: string[],
  language: 'es' | 'en',
): string {
  const safeReason = (reason || '').trim() || (language === 'en' ? '(no reason provided)' : '(razon no declarada)');
  const errLines = errors.length > 0
    ? errors.map((e) => `> - ${e}`).join('\n')
    : language === 'en'
      ? '> - (no detailed errors)'
      : '> - (sin errores detallados)';

  if (language === 'en') {
    return [
      '> ⚠️ **DRAFT — VALIDATION PENDING**',
      '> This report was generated with a user override. Automatic validation detected:',
      errLines,
      `> User-stated reason: "${safeReason}"`,
      '> Must NOT be signed by the statutory auditor in this state.',
    ].join('\n');
  }

  return [
    '> ⚠️ **BORRADOR — VALIDACION PENDIENTE**',
    '> Este reporte fue generado con override del usuario. La validacion automatica detecto:',
    errLines,
    `> Razon declarada: "${safeReason}"`,
    '> NO debe firmarse por revisor fiscal en este estado.',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Adjustments audit section (Phase 2 — Doctor de Datos)
// ---------------------------------------------------------------------------

/**
 * Documenta los ajustes aplicados por el Doctor de Datos al final del reporte
 * consolidado. Bilingue. Usa los `affected` resueltos por `applyAdjustments`
 * (que ya conocen oldBalance / newBalance / isNewAccount) para que la tabla
 * sea autoexplicativa.
 */
export function buildAdjustmentsAuditSection(
  applied: AdjustmentLedger['adjustments'],
  affected: ReturnType<typeof applyAdjustments>['affected'],
  language: 'es' | 'en',
): string {
  const isEs = language === 'es';
  const fmt = (n: number) => fmtCop(n);
  const byId = new Map<string, (typeof affected)[number]>();
  for (const row of affected) byId.set(row.adjustmentId, row);

  const lines: string[] = [];
  lines.push('---');
  lines.push('');
  lines.push(
    isEs
      ? '## Ajustes contables aplicados durante el proceso de revision'
      : '## Accounting adjustments applied during the review process',
  );
  lines.push('');
  lines.push(
    isEs
      ? 'Los siguientes ajustes fueron propuestos por el agente "Doctor de Datos" y confirmados explicitamente por el usuario antes de generar este reporte. Las cifras del cuerpo del reporte ya los reflejan.'
      : 'The following adjustments were proposed by the "Data Doctor" agent and explicitly confirmed by the user prior to generating this report. The figures in the body of the report already reflect them.',
  );
  lines.push('');
  lines.push(
    isEs
      ? '| id | Cuenta | Saldo previo | Monto ajuste | Saldo nuevo | Nueva cuenta | Razon |'
      : '| id | Account | Previous balance | Adjustment | New balance | New account | Rationale |',
  );
  lines.push('|----|--------|------------|------------|------------|------------|------|');

  for (const adj of applied) {
    const a = byId.get(adj.id);
    const shortId = (adj.id || '').slice(0, 8);
    const code = adj.accountCode;
    const name = adj.accountName || (isEs ? '(sin nombre)' : '(unnamed)');
    const oldBal = a ? fmt(a.oldBalance) : 'N/D';
    const amt = fmt(Number(adj.amount) || 0);
    const newBal = a ? fmt(a.newBalance) : 'N/D';
    const isNew = a?.isNewAccount ? (isEs ? 'Si' : 'Yes') : 'No';
    const rationale = (adj.rationale || '').replace(/\s+/g, ' ').slice(0, 200);
    lines.push(
      `| \`${shortId}\` | ${code} ${name} | ${oldBal} | ${amt} | ${newBal} | ${isNew} | ${rationale} |`,
    );
  }

  return lines.join('\n');
}
