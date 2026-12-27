/**
 * Fallos de las tres etapas del informe: estados financieros, indicadores y
 * proyecciones, acta y cumplimiento.
 *
 * Clasifica qué pasó y decide qué conviene ofrecer: repetir con los mismos
 * datos sólo cuando repetir puede servir; si el problema es el balance o un
 * dato, corregirlo. Lógica pura: se guardan los hechos del fallo y el texto se
 * arma al mostrarlo, en el idioma vigente.
 */
import type { NiifReportIntake } from '@/types/platform';
import type { PipelinePhaseId } from './pipeline-resilience';

export type ReportPhase = 'niif' | PipelinePhaseId;

/** Error de una etapa del pipeline, con lo que el servidor dijo de él. */
export class PipelinePhaseError extends Error {
  /** HTTP de la respuesta; ausente si falló ya abierta la transmisión. */
  readonly status?: number;
  /** Cuerpo JSON de la respuesta o del evento `error`. */
  readonly payload: Record<string, unknown>;
  /** El servidor cerró la transmisión sin entregar el resultado. */
  readonly endedEarly: boolean;

  constructor(
    message: string,
    info: { status?: number; payload?: unknown; endedEarly?: boolean } = {},
  ) {
    super(message);
    this.name = 'PipelinePhaseError';
    this.status = info.status;
    this.payload =
      info.payload && typeof info.payload === 'object'
        ? (info.payload as Record<string, unknown>)
        : {};
    this.endedEarly = info.endedEarly ?? false;
  }
}

/** Lee el cuerpo de un error HTTP; `null` si no es JSON. */
export function parseErrorBody(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export type PhaseFailureKind =
  | 'network'
  | 'timeout'
  | 'busy'
  | 'server'
  | 'session'
  | 'service'
  | 'balance'
  | 'data'
  | 'size';

export type PhaseFailureField = 'balance' | 'company' | 'instructions';

export interface PhaseFailure {
  /** Etapa que falló; las anteriores quedaron hechas. */
  phase: ReportPhase;
  kind: PhaseFailureKind;
  /** Motivos del validador del balance, tal como los escribe el servidor. */
  reasons: string[];
  /** Cuentas que el validador sugiere revisar. */
  accounts: string[];
  /** Datos que el servidor no aceptó. */
  fields: PhaseFailureField[];
  /** Referencia para soporte, si el servidor la dio. */
  reference: string | null;
}

const BUSY_CODES = ['openai_rate_limited', 'gateway_rate_limited'];
/** Fallos de configuración del servicio: repetir da el mismo resultado. */
const SERVICE_CODES = [
  'openai_invalid_api_key',
  'openai_quota_exceeded',
  'openai_model_not_found',
  'gateway_billing_required',
  'gateway_quota_exceeded',
  'gateway_model_not_found',
  'gateway_unauthorized',
];
const BALANCE_CODES = ['balance_validation_failed', 'preprocessed_mismatch'];

const texts = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string' && v.trim() !== '')
    : [];

function readFields(details: unknown): PhaseFailureField[] {
  const fields = texts(details).flatMap((detail): PhaseFailureField[] => {
    if (/^rawData\b/.test(detail)) return ['balance'];
    if (/^company\b/.test(detail)) return ['company'];
    if (/^instructions\b/.test(detail)) return ['instructions'];
    return [];
  });
  return Array.from(new Set(fields));
}

function readKind(err: unknown): PhaseFailureKind {
  // `fetch` y la lectura del stream señalan los cortes de red con TypeError.
  if (err instanceof TypeError) return 'network';
  if (!(err instanceof PipelinePhaseError)) return 'server';
  const code = String(err.payload.code ?? '').toLowerCase();
  if (BALANCE_CODES.includes(code)) return 'balance';
  if (BUSY_CODES.includes(code)) return 'busy';
  if (SERVICE_CODES.includes(code)) return 'service';
  if (err.endedEarly) return 'timeout';
  switch (err.status) {
    case 400:
      return 'data';
    case 401:
      return 'session';
    case 403:
      return 'service';
    case 408:
    case 504:
    case 524:
      return 'timeout';
    case 413:
      return 'size';
    case 422:
      return 'balance';
    case 429:
      return 'busy';
    default:
      return 'server';
  }
}

export function classifyPhaseFailure(err: unknown, phase: ReportPhase): PhaseFailure {
  const kind = readKind(err);
  const payload = err instanceof PipelinePhaseError ? err.payload : {};
  return {
    phase,
    kind,
    reasons: kind === 'balance' ? texts(payload.reasons) : [],
    accounts: kind === 'balance' ? texts(payload.suggestedAccounts) : [],
    fields: kind === 'data' ? readFields(payload.details) : [],
    reference:
      kind === 'server'
        ? (/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/i.exec(String(payload.detail ?? ''))?.[0] ??
          null)
        : null,
  };
}

/**
 * Qué se ofrece: `retry` repite la etapa con los mismos datos; `fix` abre los
 * datos cargados para corregirlos; `none`, ninguna de las dos serviría.
 */
export function phaseFailureAction(failure: PhaseFailure): 'retry' | 'fix' | 'none' {
  switch (failure.kind) {
    case 'balance':
    case 'data':
    case 'size':
      return 'fix';
    case 'service':
      return 'none';
    default:
      return 'retry';
  }
}

const COPY = {
  es: {
    parts: {
      niif: 'los estados financieros',
      strategy: 'los indicadores y proyecciones',
      governance: 'el acta y el cumplimiento',
    },
    done: {
      niif: '',
      strategy:
        'Los estados financieros ya están listos. Faltan los indicadores y proyecciones, y el acta y el cumplimiento.',
      governance:
        'Los estados financieros y los indicadores y proyecciones ya están listos. Faltan el acta y el cumplimiento.',
    },
    kept: 'El balance y las instrucciones siguen cargados.',
    keptDone: 'Lo que ya está listo no se repite.',
    network: 'Se perdió la conexión antes de terminar {part}. Revise su internet y reintente.',
    timeout:
      'No fue posible terminar {part}: se agotó el tiempo o se cortó la conexión. Puede reintentar.',
    busy: 'Hay demasiadas solicitudes en este momento. Espere un minuto y reintente.',
    server: 'No fue posible preparar {part} por un fallo del servidor. Puede reintentar.',
    session: 'Su sesión se cerró. Inicie sesión en otra pestaña, vuelva a esta y reintente.',
    service:
      'El servicio que prepara el informe no está disponible. No es un problema de su balance y reintentar no lo arregla. Avise a soporte; cuando quede resuelto, recargue esta página para volver a generar el informe con los datos que ya cargó.',
    serviceDone:
      'El servicio que prepara el informe no está disponible. No es un problema de su balance y reintentar no lo arregla. Avise a soporte; cuando quede resuelto, recargue esta página para completar el informe.',
    stale:
      'El balance de esta corrida ya no coincide con el que se usó en los estados financieros, y reintentar no lo arregla. Revise los datos y vuelva a generar el informe.',
    balance:
      'El balance no se puede usar así y repetir con el mismo archivo dará el mismo resultado. Corrija en su archivo lo siguiente y vuelva a subirlo:',
    balanceNoReasons:
      'El balance no se puede usar así y repetir con el mismo archivo dará el mismo resultado. Revise que el activo sea igual al pasivo más el patrimonio y vuelva a subirlo.',
    accounts: 'Cuentas que conviene revisar:',
    data: 'Falta un dato o hay uno que no se puede usar. Corríjalo y vuelva a generar el informe:',
    dataNoFields: 'Falta un dato o hay uno que no se puede usar. Revise los datos y vuelva a generar el informe.',
    size: 'El balance es demasiado grande. Suba un archivo sólo con las cuentas y los periodos del informe.',
    fields: {
      balance: 'El balance está vacío o pasa de 500.000 caracteres.',
      company: 'Los datos de la empresa están incompletos.',
      instructions: 'Las instrucciones pasan de 2.000 caracteres.',
    },
    reference: 'Si se repite, dé esta referencia a soporte: {ref}.',
  },
  en: {
    parts: {
      niif: 'the financial statements',
      strategy: 'the ratios and projections',
      governance: 'the minutes and compliance',
    },
    done: {
      niif: '',
      strategy:
        'The financial statements are ready. The ratios and projections, and the minutes and compliance, are missing.',
      governance:
        'The financial statements and the ratios and projections are ready. The minutes and compliance are missing.',
    },
    kept: 'The trial balance and the instructions are still loaded.',
    keptDone: 'What is already done is not repeated.',
    network: 'The connection was lost before finishing {part}. Check your internet and try again.',
    timeout:
      'It was not possible to finish {part}: time ran out or the connection was cut. You can try again.',
    busy: 'There are too many requests right now. Wait a minute and try again.',
    server: 'It was not possible to prepare {part} because of a server failure. You can try again.',
    session: 'You were signed out. Sign in from another tab, come back to this one and try again.',
    service:
      'The service that prepares the report is not available. It is not a problem with your trial balance and trying again will not fix it. Tell support; once it is solved, reload this page to generate the report again with the data you already loaded.',
    serviceDone:
      'The service that prepares the report is not available. It is not a problem with your trial balance and trying again will not fix it. Tell support; once it is solved, reload this page to complete the report.',
    stale:
      'The trial balance of this run no longer matches the one used for the financial statements, and trying again will not fix it. Review the data and generate the report again.',
    balance:
      'The trial balance cannot be used as it is, and repeating with the same file will give the same result. Correct the following in your file and upload it again:',
    balanceNoReasons:
      'The trial balance cannot be used as it is, and repeating with the same file will give the same result. Check that assets equal liabilities plus equity and upload it again.',
    accounts: 'Accounts worth reviewing:',
    data: 'Something is missing or cannot be used. Correct it and generate the report again:',
    dataNoFields: 'Something is missing or cannot be used. Review the data and generate the report again.',
    size: 'The trial balance is too large. Upload a file with only the accounts and periods of the report.',
    fields: {
      balance: 'The trial balance is empty or longer than 500,000 characters.',
      company: 'The company details are incomplete.',
      instructions: 'The instructions are longer than 2,000 characters.',
    },
    reference: 'If it happens again, give support this reference: {ref}.',
  },
} as const;

export interface PhaseFailureCopy {
  /** Qué partes quedaron listas y cuáles faltan; `null` si no hay ninguna lista. */
  progress: string | null;
  message: string;
  /** Qué corregir, un punto por renglón. */
  items: string[];
  accountsLabel: string;
  accounts: string[];
}

export function phaseFailureCopy(failure: PhaseFailure, language: 'es' | 'en'): PhaseFailureCopy {
  const t = COPY[language];
  const { phase, kind, reasons, fields } = failure;
  const first = phase === 'niif';
  const base = {
    progress: t.done[phase] || null,
    accountsLabel: t.accounts,
    accounts: failure.accounts,
  };
  if (kind === 'balance') {
    // En las etapas siguientes el balance ya pasó la validación: sin motivos
    // nuevos, lo que cambió son los datos guardados de la corrida.
    if (!first && reasons.length === 0) return { ...base, message: t.stale, items: [] };
    return { ...base, message: reasons.length > 0 ? t.balance : t.balanceNoReasons, items: reasons };
  }
  if (kind === 'data') {
    return {
      ...base,
      message: fields.length > 0 ? t.data : t.dataNoFields,
      items: fields.map((field) => t.fields[field]),
    };
  }
  const parts: string[] = [
    kind === 'service' && !first ? t.serviceDone : t[kind].replace('{part}', t.parts[phase]),
  ];
  if (phaseFailureAction(failure) === 'retry') parts.push(first ? t.kept : t.keptDone);
  if (failure.reference) parts.push(t.reference.replace('{ref}', failure.reference));
  return { ...base, message: parts.join(' '), items: [] };
}

/** El mismo aviso en texto corrido: es el contexto que recibe la revisión del balance. */
export function phaseFailureText(failure: PhaseFailure, language: 'es' | 'en'): string {
  const { progress, message, items, accountsLabel, accounts } = phaseFailureCopy(failure, language);
  const list = (values: string[]) => values.map((v) => `• ${v}`).join('\n');
  return [
    ...(progress ? [progress] : []),
    message,
    ...(items.length > 0 ? [list(items)] : []),
    ...(accounts.length > 0 ? [`${accountsLabel}\n${list(accounts)}`] : []),
  ].join('\n\n');
}

/**
 * Datos de la corrida para volver a abrir el formulario sin escribirlos otra
 * vez. Los ajustes confirmados y la marca de borrador eran del balance
 * anterior: no pasan a un archivo nuevo.
 */
export function intakeDraftFromRun(input: NiifReportIntake): NiifReportIntake {
  const draft: Record<string, unknown> = { ...input };
  delete draft.adjustmentLedger;
  delete draft.provisional;
  return draft as unknown as NiifReportIntake;
}
