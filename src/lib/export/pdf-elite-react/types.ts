// types.ts — Editorial Report IR (canonical intermediate representation)
// ───────────────────────────────────────────────────────────────────────────
// El composer (compose.ts, Bucket C) traduce el output de los 3 agentes
// (NIIF Analyst → Strategy Director → Governance Specialist) a este IR.
// Las páginas (Bucket B) reciben este IR y lo renderizan vía React-PDF.
// Las primitivas (Bucket A) consumen los hex/sub-shapes desde aquí.
// ───────────────────────────────────────────────────────────────────────────

export type AreaKey = 'escudo' | 'valor' | 'verdad' | 'futuro';

/**
 * BORRADOR: provisional / comparativos impracticables. BLOQUEADO: gate de
 * emitibilidad. INCOMPLETO: faltan las Partes II/III (pipeline-flujo-14).
 */
export type WatermarkKind = 'BORRADOR' | 'BLOQUEADO' | 'INCOMPLETO';

export interface NormCitation {
  /** Texto del chip ("NIIF Secc. 17", "Art. 240 ET", "Decreto 2420/2015"). */
  label: string;
  /** Link opcional (Suin Juriscol, IFRS.org). React-PDF rinde como Link. */
  href?: string;
}

export interface PortraitSpec {
  kind: 'initials' | 'image';
  /** "JR", "VE" — usado cuando kind === 'initials'. */
  initials?: string;
  /** URL pública o data URI — usado cuando kind === 'image'. */
  imageUrl?: string;
  /** Determina el gradient de fondo (escudo bordeaux, valor gold, etc.). */
  areaAccent: AreaKey;
}

/**
 * Categoría de un KPI por su NATURALEZA (reportes-export-18): la página agrupa
 * por este campo, nunca por la posición en el array.
 */
export type KpiCategory = 'estructura' | 'resultados' | 'rentabilidad' | 'liquidez';

export interface KpiCell {
  label: string;
  /** Cifra ya formateada en COP ($1.234.567,89) o ratio (12,3%). "N/D" si no hay base verificada. */
  value: string;
  unit?: string;
  /** Variación porcentual vs comparativo (firmada). */
  deltaPct?: number;
  status?: 'positive' | 'warning' | 'critical' | 'neutral';
  category?: KpiCategory;
  /** Nota visible bajo el KPI (p. ej. "△ sobre patrimonio de cierre", motivo del N/D). */
  note?: string;
}

export interface WaterfallItem {
  label: string;
  /** Importe en COP. Para 'pos': ingresos/utilidades. Para 'neg': gastos/costos/impuestos. Para 'total': cierre acumulado. */
  amount: number;
  sign: 'pos' | 'neg' | 'total';
}

export interface DialGaugeSpec {
  label: string;
  /** Posición de la AGUJA, recortada a [min, max]. No es la cifra que se imprime. */
  value: number;
  /**
   * Cifra real que se imprime (es-CO, sin recorte), p. ej. "10,00" o "10,0%".
   * "N/D" cuando no hay base (reportes-export-05). Sin este campo el componente
   * formatea `value` (compat con fixtures antiguos).
   */
  displayValue?: string;
  /** Sin dato: no se dibuja aguja y se imprime `displayValue` ("N/D"). */
  noData?: boolean;
  /** La cifra real cae fuera de [min, max]: la aguja está recortada y se rotula. */
  outOfScale?: boolean;
  min: number;
  max: number;
  /** [low, mid, high] — define las 3 zonas de color del arco. */
  thresholds: [number, number, number];
  areaAccent: AreaKey;
  /** Texto opcional debajo del gauge ("Ratio óptimo ≥ 1,5"). */
  caption?: string;
}

export interface PillarSatellite {
  id: AreaKey;
  label: string;
  score: number;
  /** KPI estrella del pilar (texto corto: "Autonomía 47 días", "EBITDA $812M"). */
  topKpi: string;
  areaAccent: AreaKey;
}

export interface PillarsSpec {
  /** Score global agregado (0-100). */
  overall: number;
  satellites: [PillarSatellite, PillarSatellite, PillarSatellite, PillarSatellite];
}

export interface ParsedTableRow {
  /** Cuenta o concepto (primera columna). */
  account: string;
  /** Resto de columnas en el mismo orden del header. */
  cells: string[];
  /** Marca filas de subtotal/total para estilizar. */
  emphasis?: 'subtotal' | 'total';
}

export interface ParsedTable {
  caption?: string;
  /** Encabezados de columna (primera = "Cuenta", restantes = periodos / variaciones). */
  headers: string[];
  rows: ParsedTableRow[];
  /**
   * Fecha de corte (ESF) o periodo cubierto (ERI/EFE/ECP) derivada de los datos
   * — NIIF para las PYMES 3.23. Nunca supone el 31-dic sin evidencia.
   */
  subtitle?: string;
  /** Moneda de presentación y grado de redondeo. */
  currencyNote?: string;
  /** Leyendas visibles (p. ej. comparativo no presentado en este estado). */
  legends?: string[];
  /** Notas estructuradas del estado (`*.notes` del JSON validado). */
  footnotes?: string[];
}

export interface FinancialStatementsSpec {
  balance: ParsedTable;
  income: ParsedTable;
  cashFlow: ParsedTable;
  equity: ParsedTable;
}

export interface NoteBlock {
  heading: string;
  /** Markdown ya filtrado (sin code blocks, sin HTML). */
  bodyMarkdown: string;
  citations: NormCitation[];
}

/**
 * Análisis de punto de equilibrio operativo. Markdown limpio producido por
 * el Director de Estrategia (`report.strategicAnalysis.breakEvenAnalysis`).
 * Renderizado por `BreakEvenPage`. Si vacío, la página se omite.
 */
export interface BreakEvenSpec {
  bodyMarkdown: string;
  citations: NormCitation[];
}

/**
 * Proyección de flujo de caja a 12 meses. Markdown del Director de Estrategia
 * (`report.strategicAnalysis.projectedCashFlow`). Renderizado por
 * `ProjectedCashFlowPage`. Si vacío, la página se omite.
 */
export interface ProjectedCashFlowSpec {
  bodyMarkdown: string;
  citations: NormCitation[];
}

/**
 * Borrador del acta de asamblea (aprobación de EEFF, Art. 187 Ley 222/1995).
 * Markdown del Especialista de Gobierno (`report.governance.shareholderMinutes`).
 * Renderizado por `ShareholderMinutesPage`. Si vacío, la página se omite.
 */
export interface ShareholderMinutesSpec {
  bodyMarkdown: string;
  citations: NormCitation[];
}

// ───────────────────────────────────────────────────────────────────────────
// Audit specialized — 4 auditores (NIIF / Tributario / Legal / Fiscal)
// ───────────────────────────────────────────────────────────────────────────

export type AuditFindingSeverity = 'critico' | 'alto' | 'medio' | 'bajo' | 'informativo';
export type AuditFindingDomain = 'niif' | 'tributario' | 'legal' | 'revisoria';
/**
 * `no_emitida`: sin dictamen del Revisor Fiscal (su auditor falló o no hubo
 * opinión). Una opinión ausente NO es una abstención (NIA 705 exige evidencia
 * para abstenerse) — auditoria-calidad-04.
 */
export type AuditOpinionKind =
  | 'favorable'
  | 'con_salvedades'
  | 'desfavorable'
  | 'abstension'
  | 'no_emitida';

/** Cobertura de los 4 dominios de la auditoría especializada. */
export interface AuditCoverageSpec {
  completed: number;
  total: 4;
  /** true cuando algún auditor no completó su revisión: el score es PARCIAL. */
  partial: boolean;
}

export interface AuditFindingRow {
  code: string;
  severity: AuditFindingSeverity;
  domain: AuditFindingDomain;
  title: string;
  description: string;
  normReference: string;
  recommendation: string;
  impact: string;
}

export interface AuditorScoreCard {
  domain: AuditFindingDomain;
  auditorName: string;
  complianceScore: number;
  findingCount: number;
  failed: boolean;
}

/**
 * Resumen visual de la Auditoría Especializada. Compuesto desde un
 * `AuditReport` (4-auditor pipeline `/api/financial-audit`). Renderizado por
 * `AuditFindingsPage`. Si undefined, la página se omite — el usuario no
 * activó `outputOptions.auditPipeline` o la corrida falló.
 */
export interface AuditFindingsSpec {
  /** `null` = sin puntaje entregado → "N/D" (nunca 0). */
  overallScore: number | null;
  opinionType: AuditOpinionKind;
  opinionText: string;
  auditorCards: AuditorScoreCard[];
  /** Top-N findings ordenados por severidad descendente. */
  topFindings: AuditFindingRow[];
  findingCounts: Record<AuditFindingSeverity, number>;
  executiveSummary: string;
  /**
   * Cobertura de dominios (auditoria-calidad-21). Con `partial` el score es un
   * promedio de los dominios completados y se rotula "PARCIAL (n/4)"; con 0
   * dominios completados es N/D. Ausente = informe previo sin el dato.
   */
  coverage?: AuditCoverageSpec;
}

// ───────────────────────────────────────────────────────────────────────────
// Quality meta-audit — 12 dimensiones (ISO 25012, ISO 42001, IASB)
// ───────────────────────────────────────────────────────────────────────────

export interface QualityDimensionBar {
  name: string;
  score: number;
  framework: string;
}

/**
 * Resumen visual de la Meta-auditoría de Calidad. Compuesto desde un
 * `QualityAssessment` (single-agent meta-auditor `/api/financial-quality`).
 * Renderizado por `QualityMetaAuditPage`. Si undefined, la página se omite.
 */
/** `null` = el meta-auditor no entregó la cifra → la página imprime "N/D" (nunca 0 / 'F'). */
/**
 * Sello de calidad v2.1 (Spec v2.1 Parte V): veredicto que se muestra en la
 * PDF. El `grade` A+..F es interno y se rotula como tal (auditoria-calidad-10).
 */
export interface QualitySelloSpec {
  type: 'certificada' | 'con_observaciones' | 'requiere_correccion' | 'no_evaluable';
  title: string;
  /** Score global v2.1 (0-10, un decimal); null = N/D. */
  score10: number | null;
  approvedCount: number;
  evaluatedCount: number;
  bottomLine: string;
}

export interface QualityScoresSpec {
  /** Score interno 0-100 derivado del score global v2.1 (no el del LLM). */
  overallScore: number | null;
  /** Grade interno (cortes A+ ≥ 95 … F < 60) derivado de `overallScore`. */
  grade: string | null;
  /** Sello v2.1 recalculado de las dimensiones (ausente en IR previos). */
  sello?: QualitySelloSpec | null;
  dimensions: QualityDimensionBar[];
  ifrs18Ready: boolean | null;
  ifrs18Score: number | null;
  ifrs18Gaps: string[];
  dataQuality: {
    completeness: number | null;
    accuracy: number | null;
    consistency: number | null;
    timeliness: number | null;
    validity: number | null;
  };
  aiGovernance: {
    traceability: number | null;
    explainability: number | null;
    antiHallucination: number | null;
    humanOversight: number | null;
  };
  executiveSummary: string;
}

export interface RecommendationItem {
  title: string;
  bodyMarkdown: string;
  areaAccent: AreaKey;
}

export interface AdjustmentRow {
  cuenta: string;
  descripcion: string;
  /** En COP. Positivo = cargo, negativo = abono. */
  ajuste: number;
  norma?: string;
}

export interface ReportMeta {
  companyName: string;
  nit: string;
  entityType?: string;
  fiscalPeriod: string;
  comparativePeriod?: string;
  /**
   * Grupo NIIF declarado en el JSON validado (1 plenas, 2 PYMES, 3 micro).
   * Decide las citas normativas de los estados; null = no declarado.
   */
  niifGroup?: 1 | 2 | 3 | null;
  generatedAt: string;
  language: 'es' | 'en';
  /** Si presente, modifica el CoverPage (BORRADOR / INCOMPLETO amarillo, BLOQUEADO bordeaux). */
  watermark?: WatermarkKind;
  /**
   * Subtitulo del watermark — se renderiza debajo del titulo en CoverPage cuando
   * existe. Casos canonicos:
   *  - 'COMPARATIVOS IMPRACTICABLES' (NIC 1 par. 38): los datos no permiten
   *    presentar info comparativa fiable; el dictamen se emite con borrador.
   *  - 'PROVISIONAL' / 'DRAFT': borrador a la espera de validacion humana.
   * El compose.ts lo emite junto con `watermark` segun los disparadores.
   */
  watermarkSubtitle?: string;
}

export interface CoverSpec {
  title: string;
  subtitle: string;
  accentArea: AreaKey;
}

/**
 * Sección del informe que la tabla de contenido puede numerar. Cada página que
 * abre una sección lleva un `<TocAnchor id=…>` (reportes-export-21).
 */
export type TocAnchorId =
  | 'director'
  | 'kpi'
  | 'statements'
  | 'waterfall'
  | 'dials'
  | 'breakEven'
  | 'projectedCashFlow'
  | 'pillars'
  | 'notes'
  | 'recommendations'
  | 'minutes'
  | 'audit'
  | 'quality'
  | 'appendix';

/**
 * Recolector de anclas de la tabla de contenido (reportes-export-21): recibe
 * la página real en la que cayó cada `<TocAnchor>` durante la pasada de
 * medición de `render.ts`. Sólo existe en tiempo de ejecución.
 */
export type TocAnchorCollector = (anchor: TocAnchorId, pageNumber: number) => void;

export interface TocEntry {
  label: string;
  /**
   * Página real en el PDF. La fija `render.ts` tras una pasada de medición
   * (`resolveTocEntries`); `<= 1` = sin número (la página 1 es la portada) y
   * la tabla imprime '—'.
   */
  page: number;
  /** TEMA N: ... va uppercase, secciones de front-matter no. */
  uppercase: boolean;
  /** Página que abre la sección; sin ancla la entrada no se puede numerar. */
  anchor?: TocAnchorId;
}

export interface TocSpec {
  entries: TocEntry[];
}

export interface DirectorLetterSpec {
  portrait: PortraitSpec;
  /** Markdown ya filtrado. */
  bodyMarkdown: string;
  citations: NormCitation[];
  /** Nombre del firmante ("Vanessa Espinal", "Equipo 1+1"). */
  signerName: string;
  signerRole: string;
}

export interface KpiGridSpec {
  /** Hasta 13 KPIs agrupados por `category` (4 grupos de 3-4). Nunca se recortan en silencio. */
  kpis: KpiCell[];
}

export interface AppendixSpec {
  adjustmentsTable?: AdjustmentRow[];
  validationWarnings?: string[];
  /** Bloque mono completo de control totals (transparency artifact). */
  bindingTotalsBlock?: string;
  /**
   * Firma de integridad de la versión (o su ausencia declarada). La añade la
   * ruta de exportación con `appendPdfProvenance`; el composer no la produce.
   */
  integritySeal?: { title: string; lines: string[] };
}

/**
 * Bloque de firma renderizado por `renderSignatureBlock()` en formato
 * Ley 43/1990. Se inyecta en el PDF al cierre del dictamen y de la
 * certificacion del contador. Si null → placeholders con lineas
 * "__________________________________".
 */
export interface SignatureBlockSpec {
  /** Texto pre-renderizado por renderSignatureBlock — multilinea. */
  rendered: string;
}

/**
 * Parrafo de Enfasis NIA 706 §A1 — encabezado bold + cuerpo + cierre literal
 * "Nuestra opinion no se modifica respecto a esta cuestion". Se posiciona
 * post-opinion y antes de "Otras responsabilidades / Cuestiones".
 */
export interface EmphasisParagraphSpec {
  /** Titulo en negrita ("Parrafo de Enfasis", "Parrafo de Otras Cuestiones"). */
  heading: string;
  /** Cuerpo (Markdown limpio, sin tablas ni HTML). */
  bodyMarkdown: string;
}

/**
 * Toggle del intake — controla qué páginas del PDF renderizar. El usuario
 * destilda entregables en la pantalla "Configuración del Reporte" (paso 3
 * de NiifReportIntake). Se propaga al export y EditorialReportDoc gatea cada
 * página con el flag correspondiente. Si undefined → renderiza TODO (modo
 * defensivo: si el cliente no envía toggles, asumimos el set completo).
 *
 * Mapeo flag → página(s):
 *   financialStatements      → SectionDivider "Estados" + StatementsPages
 *   kpiDashboard             → KPIGridPage + DialGaugePage + WaterfallPnLPage
 *   cashFlowProjection       → ProjectedCashFlowPage
 *   breakevenAnalysis        → BreakEvenPage
 *   notesToFinancialStatements → NotesPage
 *   shareholdersMinutes      → ShareholderMinutesPage
 *   auditPipeline            → (ya gated por auditFindings spec)
 *   metaAudit                → (ya gated por qualityScores spec)
 *   excelExport              → N/A (botón separado, no PDF)
 *   comparativeAnalysis      → columnas comparativas dentro de StatementsPages
 *                              (implícito — siempre se renderiza si existen)
 */
export interface OutputOptionsToggle {
  financialStatements?: boolean;
  kpiDashboard?: boolean;
  cashFlowProjection?: boolean;
  breakevenAnalysis?: boolean;
  notesToFinancialStatements?: boolean;
  shareholdersMinutes?: boolean;
  auditPipeline?: boolean;
  metaAudit?: boolean;
  excelExport?: boolean;
  comparativeAnalysis?: boolean;
}

// ───────────────────────────────────────────────────────────────────────────
// EditorialReport — IR canónico que recibe EditorialReportDoc.
// ───────────────────────────────────────────────────────────────────────────
export interface EditorialReport {
  meta: ReportMeta;
  /**
   * Sólo en tiempo de ejecución (no forma parte del IR serializable): el
   * recolector de la pasada de medición de la tabla de contenido. Viaja en el
   * IR y no en un contexto de React porque las rutas de Next empaquetan React
   * con la condición `react-server`, que no expone `createContext` (el build
   * fallaba en /api/financial-report/export).
   */
  tocCollector?: TocAnchorCollector | null;
  /**
   * Toggle del intake — si undefined, EditorialReportDoc renderiza el set
   * completo (default histórico). Si presente, cada página se gatea contra
   * el flag correspondiente.
   */
  outputOptions?: OutputOptionsToggle;
  cover: CoverSpec;
  toc: TocSpec;
  directorLetter: DirectorLetterSpec;
  kpiGrid: KpiGridSpec;
  waterfall: { items: WaterfallItem[] };
  dialGauges: { gauges: DialGaugeSpec[] };
  /** Opcional — si pillars del orchestrator no se calculan, OrbitalPillarsPage se omite. */
  pillars?: PillarsSpec;
  statements: FinancialStatementsSpec;
  /** Punto de equilibrio (opcional — página se omite si bodyMarkdown vacío). */
  breakEven?: BreakEvenSpec;
  /** Flujo de caja proyectado 12m (opcional — página se omite si vacío). */
  projectedCashFlow?: ProjectedCashFlowSpec;
  notes: { blocks: NoteBlock[] };
  recommendations: { items: RecommendationItem[] };
  /** Acta de asamblea / minutas (opcional — página se omite si vacía). */
  shareholderMinutes?: ShareholderMinutesSpec;
  /** Auditoría Especializada (4 auditores). Omitida si el pipeline no corrió. */
  auditFindings?: AuditFindingsSpec;
  /** Meta-auditoría de Calidad (12 dimensiones). Omitida si no se corrió. */
  qualityScores?: QualityScoresSpec;
  appendix: AppendixSpec;
  /**
   * Firmas dinamicas (Representante Legal, Revisor Fiscal, Contador Publico).
   * Si null/undefined → ClosingPage / DirectorLetter usan placeholders.
   */
  signatureBlock?: SignatureBlockSpec;
  /**
   * Parrafos de Enfasis NIA 706 §A1 / Otras Cuestiones NIA 706 §8-9.
   * Se renderizan post-opinion en la pagina del dictamen / closing.
   */
  emphasisParagraphs?: EmphasisParagraphSpec[];
}

/** Estado del gate "informe no emitible" (extensible cuando audit-report-emittable aterrice). */
export interface EmittableGate {
  ok: boolean;
  blockers: string[];
}
