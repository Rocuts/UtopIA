'use client';

import { useState, useEffect, useRef, useCallback, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { cn } from '@/lib/utils';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useLanguage } from '@/context/LanguageContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { ReportFollowUpChat } from './ReportFollowUpChat';
import { RepairChat } from './repair/RepairChat';
import { ReportDiff } from './ReportDiff';
import { HtmlReportViewer } from './HtmlReportViewer';
import { AuditReuseNotice } from './AuditReuseNotice';
import { PipelineProgress } from './PipelineProgress';
import { ReportChecks } from './ReportChecks';
import { ReportMarkdown } from './ReportMarkdown';
import { AvisoIA } from '@/components/privacy/AvisoIA';
import type {
  ProvisionalFlag,
  Adjustment,
  AdjustmentLedger,
} from '@/lib/agents/repair/types';
import type {
  FinancialReport,
  ReportSection,
  QualityGrade,
  NiifReportIntake,
} from '@/types/platform';
import { normalizeRegimenTributario } from './intake/niifIntakeValidation';
import type {
  FinancialReport as BackendFinancialReport,
  FinancialProgressEvent,
  CompanyInfo,
  NiifAnalysisResult,
  StrategicAnalysisResult,
  GovernanceResult,
  FiscalSnapshot,
  ReportValidationResult,
  ReportEmittabilityState,
} from '@/lib/agents/financial/types';
import { buildConsolidatedReportMarkdown } from '@/lib/agents/financial/consolidated-markdown';
import type { NiifAncora } from '@/lib/agents/financial/ancora/types';
import { formatCopFromCents } from '@/lib/agents/financial/contracts/money';
import type {
  AuditReport as BackendAuditReport,
  AuditProgressEvent,
  AuditDomain,
} from '@/lib/agents/financial/audit/types';
import type { QualityAssessment as BackendQualityAssessment } from '@/lib/agents/financial/quality/types';
import type { ReportIterationTurn } from './types';
import { consumeSSE, fetchSSEWithRetry } from '@/lib/sse/consume';
import {
  recallUploadedPreprocessed,
  MAX_FORWARDED_PREPROCESSED_CHARS,
} from '@/lib/upload/preprocessed-handoff';
import { dict } from '@/lib/i18n/dictionaries';
import {
  resolveReportExportBlock,
  reportExportBlockCopy,
  reportExportDegradedNotice,
} from './report-export-gate';
import { htmlEntityFields } from './html-entity-fields';
import { derivePeriodBounds } from '@/lib/reports/period-bounds';
import { foldReportQualifications } from '@/lib/reports/fold-qualifications';
import { isProvisionalDraft } from '@/lib/reports/provenance-stamp';
import { buildFiscalOpinionPipeline } from './fiscalOpinionPipeline';
import { isReusedAuditResult } from '@/lib/reports/audit-result-notice';
import { fileReceiptNotice } from '@/lib/reports/signature-texts';
import {
  attachServerVersion,
  detachServerVersion,
  markUserEdited,
  readUserEdited,
  readReportRef,
  readServerVersion,
  type ReportProvenance,
  type ReportRef,
} from '@/lib/reports/report-ref';
import {
  CLIENT_REPORT_MODEL_ID,
  detectMissingPhases,
  mergeWarnings,
  saveNiifCheckpoint,
  loadNiifCheckpoint,
  clearNiifCheckpoint,
  type PipelinePhaseId,
} from './pipeline-resilience';
import { PhaseFailureNotice } from './PhaseFailureNotice';
import {
  PipelinePhaseError,
  classifyPhaseFailure,
  intakeDraftFromRun,
  parseErrorBody,
  phaseFailureText,
  type PhaseFailure,
  type ReportPhase,
} from './phase-failure';

// ─── Capa 5 — Helpers contexto fiscal ────────────────────────────────────────

/**
 * Construye el bloque de texto que se inyecta al asistente como contexto fiscal
 * automático. Formateado en texto plano para máxima compatibilidad con el seed bus.
 *
 * Formato: "CONTEXTO FISCAL AUTOMÁTICO — {empresa} · {periodo}\nF01-F10 + score + alertas"
 */
export function buildFiscalContextBlock(
  snap: FiscalSnapshot,
  company: CompanyInfo,
  language: 'es' | 'en',
): string {
  const { anchor, riskScore, period } = snap;
  // Rótulos desde el diccionario (es/en). F04 = F02 − F03 es una posición de
  // referencia contable, no una liquidación: rotularla "Neto a Pagar/Saldo a
  // Favor" le decía al asistente que era un valor a pagar o a devolver
  // (tributario-modulos-02).
  const lbl = dict[language].elite.areas.escudo.autowire.contextBlock;
  const label = `${lbl.header} — ${company.name} · ${period}`;

  const fmtPct = (n: number) => `${n.toFixed(1)}%`;

  const lines: string[] = [
    label,
    '─'.repeat(60),
    `${lbl.f01}: ${formatCopFromCents(BigInt(anchor.f01))}`,
    `${lbl.f02}: ${formatCopFromCents(BigInt(anchor.f02))}`,
    `${lbl.f03}: ${formatCopFromCents(BigInt(anchor.f03))}`,
    `${lbl.f04}: ${formatCopFromCents(BigInt(anchor.f04))}`,
    `${lbl.f05}: ${formatCopFromCents(BigInt(anchor.f05))}`,
    `${lbl.f06}: ${formatCopFromCents(BigInt(anchor.f06))}`,
    `${lbl.f07}: ${formatCopFromCents(BigInt(anchor.f07))}`,
    `${lbl.f08}: ${formatCopFromCents(BigInt(anchor.f08))}`,
    `${lbl.f09}: ${fmtPct(anchor.f09)}`,
    `${lbl.f10}: ${fmtPct(anchor.f10)}`,
    '─'.repeat(60),
  ];

  // El Score DIAN sólo significa algo con base gravable: sus seis factores son
  // razones sobre F01 o sobre los ingresos. Con F01 = $0 el cálculo devuelve
  // `publicable: false` y aquí NO se publica la cifra — un "0/100 bajo" que en
  // realidad es ausencia de datos sería una afirmación de bajo riesgo que el
  // balance no soporta (auditoría 2026-08, superficie 6). El campo llega por
  // JSON desde `computeRiskScore`; el `FiscalRiskScore` público aún no lo
  // declara, de ahí el ensanche estructural local.
  const scoreMeta = riskScore as { publicable?: boolean; noPublicableMotivo?: string | null };
  if (scoreMeta.publicable === false) {
    lines.push(
      language === 'es'
        ? `Score DIAN: NO DETERMINABLE — ${scoreMeta.noPublicableMotivo ?? 'sin base gravable (F01 = $0).'}`
        : `DIAN risk score: NOT DETERMINABLE — no taxable base for the period (F01 = $0); the score model has nothing to measure.`,
    );
  } else {
    lines.push(`Score DIAN: ${riskScore.score}/100 — ${riskScore.nivel.toUpperCase()}`);
  }

  if (anchor.alertas.length > 0) {
    lines.push(`${lbl.alertasLabel}:`);
    for (const alerta of anchor.alertas) {
      lines.push(`  · [${alerta.severidad.toUpperCase()}] ${alerta.codigo}: ${alerta.mensaje}`);
    }
  }

  return lines.join('\n');
}

// ─────────────────────────────────────────────────────────────────────────────

/** Etiqueta de sub-fase usada en los mensajes de error de `runSSEPhase`. */
const PHASE_LABELS: Record<'niif' | 'strategy' | 'governance', { es: string; en: string }> = {
  niif: { es: 'La etapa de estados financieros', en: 'The financial statements stage' },
  strategy: { es: 'La etapa de indicadores y proyecciones', en: 'The ratios and projections stage' },
  governance: { es: 'La etapa de acta y cumplimiento', en: 'The minutes and compliance stage' },
};

// ─── Registro de la corrida a nivel de MÓDULO ───────────────────────────────
// Auditoría 2026-08. La corrida vivía atada al ciclo de vida del componente:
// el cleanup del efecto hacía `controller.abort()`, así que cambiar el idioma,
// navegar a otra área o cualquier re-render que tocara las dependencias mataba
// un trabajo de 3-5 minutos ya pagado — a veces sin siquiera mostrar un error
// (el `AbortError` se traga y el spinner giraba para siempre).
//
// Al mover el registro al módulo:
//   · el desmontaje del componente YA NO aborta el fetch. Los checkpoints se
//     escriben vía `setLastCompletedReport`, que vive en WorkspaceContext (en
//     el layout, no se desmonta), así que la corrida termina y persiste aunque
//     el usuario se vaya a otra pantalla.
//   · un remount no re-dispara la misma corrida (`dispatchedInput` compara
//     identidad del intake), que sería cobrar dos veces el mismo reporte.
// Sigue siendo una mitigación: la arquitectura definitiva es el `runId`
// server-side del POST-MVP NOTE de arriba.
const runtimeRun: {
  /** Identidad del intake ya despachado. Evita re-disparos en remount. */
  dispatchedInput: unknown;
  /**
   * Intake de la corrida anterior. Distingue "primera corrida" de
   * "regeneración" (ajustes del Doctor, provisional, reintento), que exige
   * limpiar auditoría y calidad de la corrida previa.
   */
  startedInput: unknown;
  controller: AbortController | null;
  inFlight: boolean;
  /**
   * Fallo de la etapa NIIF y el intake al que pertenece. Al detenerse la
   * corrida el componente se desmonta si la persona está en otra pantalla: sin
   * esto, al volver no sabría por qué se detuvo ni podría reintentar. Las
   * etapas siguientes no lo necesitan: se vuelve al informe parcial guardado.
   */
  niifFailure: { input: unknown; failure: PhaseFailure } | null;
} = {
  dispatchedInput: null,
  startedInput: null,
  controller: null,
  inFlight: false,
  niifFailure: null,
};

const newRepairConvId = () => `repair-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// ─── POST-MVP NOTE ──────────────────────────────────────────────────────────
// La orquestacion del pipeline de 3 fases esta en el cliente (este useEffect).
// Es fragil: `ERR_NETWORK_CHANGED`, cambios de red, VPN, o cierre del tab
// pueden perder trabajo ya completado por el servidor. Para la version
// production-grade (post-MVP) hay que migrar a Vercel Workflow DevKit:
// cada fase se convierte en `step.do(...)` con checkpoints automaticos en
// Blob/KV, retries built-in y resume crash-safe. El cliente solo guarda un
// `runId` y se conecta para leer progreso. Ver `docs/POST_MVP_WORKFLOW_MIGRATION.md`.
// Los parches defensivos que siguen (checkpoint local tras Fase 1, fases 2/3
// no-bloqueantes, retry en Fase 3) son mitigaciones MVP, no la arquitectura
// final.
// ────────────────────────────────────────────────────────────────────────────

/** Código con que el servidor avisa que otra solicitud genera el mismo resultado. */
const AUDIT_IN_PROGRESS = 'AUDIT_RESULT_IN_PROGRESS';
const AUDIT_IN_PROGRESS_RETRIES = 4;
const AUDIT_IN_PROGRESS_DELAY_MS = 5_000;

/**
 * Fetch con reintentos ante errores de red transitorios (`TypeError: Failed to
 * fetch`, p.ej. `ERR_NETWORK_CHANGED`). Solo reintenta errores de RED — los
 * HTTP no-ok y los errores de parseo NO se reintentan (probablemente son
 * deterministas). Respeta `AbortSignal` durante el backoff para no bloquear
 * unmounts del componente.
 */
export async function fetchJSONWithRetry<T>(
  url: string,
  init: RequestInit,
  opts: { retries?: number; backoffMs?: number[] } = {},
): Promise<T> {
  const retries = opts.retries ?? 2;
  const backoff = opts.backoffMs ?? [1000, 3000];
  const signal = init.signal ?? undefined;
  let lastErr: unknown;
  let inProgressLeft = AUDIT_IN_PROGRESS_RETRIES;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const res = await fetch(url, init);
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        // Otra solicitud (p. ej. la que perdió la conexión) sigue generando el
        // mismo resultado: se vuelve a pedir, no se da por fallida.
        if (res.status === 409 && errBody.includes(AUDIT_IN_PROGRESS) && inProgressLeft-- > 0) {
          await new Promise((resolve) => setTimeout(resolve, AUDIT_IN_PROGRESS_DELAY_MS));
          attempt -= 1;
          continue;
        }
        throw new Error(`HTTP ${res.status}: ${errBody.slice(0, 300)}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      const e = err as Error;
      if (e.name === 'AbortError') throw err;
      const isNetwork = err instanceof TypeError;
      if (!isNetwork || attempt === retries) throw err;
      lastErr = err;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, backoff[attempt] ?? 3000);
        const onAbort = () => {
          clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
      });
    }
  }
  throw lastErr;
}

// ─── Wave 3.F2 — orquestación cliente de los 3 endpoints split ────────────
// `runSSEPhase` envuelve `fetchSSEWithRetry + consumeSSE` para los 3 endpoints
// nuevos (`/niif`, `/strategy`, `/governance`). Cada endpoint emite el mismo
// canal `progress` (FinancialProgressEvent passthrough) y un evento nombrado
// específico cuyo payload acarrea el resultado. El helper centraliza el
// patrón: una sola caja `{ value }` se llena desde el handler del evento
// específico, los progress events se propagan al UI, y los errores se
// re-lanzan con un mensaje contextualizado por sub-fase (Capa 3 — diagnóstico
// por fase concreta, no genérico "Phase 1 falló").
//
// `phaseLabel` se inyecta en el wrapper de error → el usuario ve "Strategy
// Director falló: <detail backend>" en vez del legacy "Phase 1 falló".
// ────────────────────────────────────────────────────────────────────────────

interface SubPhaseHandlers {
  /** Callback para FinancialProgressEvent (stage_start, stage_progress, stage_complete). */
  onProgress?: (evt: FinancialProgressEvent) => void;
  /**
   * Advertencias de validación emitidas por el backend como `event: warning`.
   *
   * Auditoría 2026-08 (P0 `sse-warnings-descartados-cliente`): el backend
   * emitía por este canal los errores del validador de identidades contables
   * (ecuación patrimonial rota, EFE que no cierra, ECP que no cuadra contra el
   * patrimonio del balance, totales que no coinciden con el preprocesador) y
   * el cliente NO registraba handler, así que `consumeSSE` los descartaba en
   * silencio. El sistema detectaba que las cifras estaban mal y el usuario
   * recibía un reporte de apariencia impecable.
   */
  onWarning?: (warnings: string[]) => void;
  /** Manejadores adicionales para eventos sidecar (ej. fiscal_snapshot). */
  onExtra?: Record<string, (raw: unknown) => void>;
}

async function runSSEPhase<T>(
  url: string,
  body: unknown,
  eventName: string,
  signal: AbortSignal,
  phaseLabel: string,
  handlers: SubPhaseHandlers = {},
): Promise<T> {
  const res = await fetchSSEWithRetry(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Stream': 'true' },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new PipelinePhaseError(
      `${phaseLabel} falló (HTTP ${res.status}): ${errBody.slice(0, 300)}`,
      { status: res.status, payload: parseErrorBody(errBody) },
    );
  }

  const box: { value: T | null } = { value: null };

  const extraHandlers: Record<string, (raw: unknown) => void> = handlers.onExtra ?? {};

  await consumeSSE(res, signal, {
    progress: (raw) => {
      handlers.onProgress?.(raw as FinancialProgressEvent);
    },
    warning: (raw) => {
      const { warnings } = (raw ?? {}) as { warnings?: unknown };
      if (!Array.isArray(warnings)) return;
      const texts = warnings.filter((w): w is string => typeof w === 'string');
      if (texts.length > 0) handlers.onWarning?.(texts);
    },
    [eventName]: (raw) => {
      box.value = raw as T;
    },
    ...extraHandlers,
    error: (raw) => {
      const { detail } = raw as { detail?: string };
      // Contextualizamos el error con el nombre de la sub-fase. El backend ya
      // tradujo el error técnico (`toFriendlyError`); aquí solo prepondemos
      // qué fase fue la que falló para que la UI sepa qué reintentar.
      throw new PipelinePhaseError(
        `${phaseLabel} falló: ${detail || 'el servidor no dio el motivo'}`,
        { payload: raw },
      );
    },
  });

  // `consumeSSE` retorna sin lanzar al abortar: sin esto, una corrida cancelada
  // se mostraba como un fallo encima de la que la reemplazó.
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');

  if (box.value === null) {
    throw new PipelinePhaseError(
      `${phaseLabel} cerró el stream sin enviar '${eventName}'. ` +
        `Probable causa: alguno de los pases internos agotó su presupuesto de tiempo. ` +
        `Reintenta — el siguiente intento aprovecha el caché de prompt y suele cerrar en la mitad del tiempo.`,
      { endedEarly: true },
    );
  }

  return box.value;
}

// ─── Wave 4.F8 — helpers cliente para metadata determinístico HTML v8.1 ────
// El endpoint `/api/financial-report/html` exige un bloque `metadata`
// pre-cocinado por el caller (hash SHA-256, cobertura por clase PUC,
// confianza global). Los helpers de `src/lib/preprocessing/v8-helpers.ts`
// son server-side (importan `node:crypto`) — bundlearlos en un client
// component rompe el build, así que reimplementamos los 3 cómputos aquí con
// Web Crypto API + walk genérico del JSON. Misma semántica determinística.
// ────────────────────────────────────────────────────────────────────────────

/** Espejo del `CoverageByClass` Zod en `contracts/html-editor.ts`. */
interface ClientCoverageRow {
  classCode: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '25';
  auxiliariesCount: number;
  totalSaldoCop: string;
  percentOfFolio: string;
}

/** Espejo del `ConfidenceBucket` Zod. */
interface ClientConfidenceBucket {
  highPct: number;
  mediumPct: number;
  lowPct: number;
}

/** Formatea decimal a `es-CO` con coma y 1 decimal — determinístico (sin Intl). */
function formatPercentEsCoClient(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded).toFixed(1);
  return sign + abs.replace('.', ',');
}

/** MoneyCop: pesos → centavos como string. Mismo helper que server. */
function toMoneyCopStringClient(pesos: number): string {
  return Math.round(pesos * 100).toString();
}

/**
 * Cobertura por clase PUC para el Slide 12 — re-implementación cliente del
 * `summarizeCoverage()` server. El `preprocessed` viaja como `unknown` por
 * SSE; aquí lo navegamos defensivamente. Si la shape no matchea (snapshot
 * de versión vieja, p.ej.), retornamos array vacío para no romper el HTML.
 */
function clientSummarizeCoverage(preprocessed: unknown): ClientCoverageRow[] {
  if (!preprocessed || typeof preprocessed !== 'object') return [];
  const root = preprocessed as Record<string, unknown>;
  const primary = root.primary as Record<string, unknown> | undefined;
  if (!primary) return [];

  // Control totals → activo total (denominador del % cobertura).
  const ct = primary.controlTotals as Record<string, unknown> | undefined;
  const totalAssetsRaw = ct && typeof ct.activo === 'number' ? (ct.activo as number) : 0;
  const totalAssets = Math.abs(totalAssetsRaw);

  // `classes: PUCClass[]` — cada clase tiene `accounts[]` con `code, balance, isLeaf, level`.
  const classes = Array.isArray(primary.classes) ? (primary.classes as Array<Record<string, unknown>>) : [];

  const codes: ClientCoverageRow['classCode'][] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '25'];

  return codes.map((classCode) => {
    let auxiliariesCount = 0;
    let total = 0;

    if (classCode === '25') {
      const class2 = classes.find((c) => c.code === 2);
      if (class2 && Array.isArray(class2.accounts)) {
        const accounts25 = (class2.accounts as Array<Record<string, unknown>>).filter(
          (acc) => typeof acc.code === 'string' && (acc.code as string).startsWith('25'),
        );
        auxiliariesCount = accounts25.filter(
          (acc) => acc.isLeaf === true || acc.level === 'Auxiliar',
        ).length;
        total = accounts25.reduce(
          (sum, acc) => sum + (acc.isLeaf === true && typeof acc.balance === 'number' ? (acc.balance as number) : 0),
          0,
        );
      }
    } else {
      const cls = classes.find((c) => c.code === parseInt(classCode, 10));
      if (cls && Array.isArray(cls.accounts)) {
        const accounts = cls.accounts as Array<Record<string, unknown>>;
        auxiliariesCount = accounts.filter(
          (acc) => acc.isLeaf === true || acc.level === 'Auxiliar',
        ).length;
        total = accounts.reduce(
          (sum, acc) => sum + (acc.isLeaf === true && typeof acc.balance === 'number' ? (acc.balance as number) : 0),
          0,
        );
      }
    }

    const percent = totalAssets > 0 ? (Math.abs(total) / totalAssets) * 100 : 0;
    return {
      classCode,
      auxiliariesCount,
      totalSaldoCop: toMoneyCopStringClient(total),
      percentOfFolio: formatPercentEsCoClient(percent),
    };
  });
}

/**
 * Walk recursivo del JSON contando literales `confidence`. Espejo cliente del
 * `aggregateConfidence` server. Spec §1.5: null/undefined → high implícito
 * (NO se cuenta), 'medium'/'low' activan el dot visual.
 */
function clientAggregateConfidence(payload: {
  niif: unknown;
  strategy: unknown;
  governance: unknown;
}): ClientConfidenceBucket {
  const sink = { high: 0, medium: 0, low: 0 };
  const visit = (val: unknown) => {
    if (val == null || typeof val !== 'object') return;
    if (Array.isArray(val)) {
      for (const item of val) visit(item);
      return;
    }
    const obj = val as Record<string, unknown>;
    if ('confidence' in obj) {
      const c = obj.confidence;
      if (c === 'high' || c === 'medium' || c === 'low') sink[c as 'high' | 'medium' | 'low'] += 1;
    }
    for (const key of Object.keys(obj)) {
      if (key === 'confidence') continue;
      visit(obj[key]);
    }
  };
  visit(payload.niif);
  visit(payload.strategy);
  visit(payload.governance);

  const total = sink.high + sink.medium + sink.low;
  if (total === 0) return { highPct: 100, mediumPct: 0, lowPct: 0 };
  const round1 = (v: number) => Math.round((v / total) * 1000) / 10;
  return {
    highPct: round1(sink.high),
    mediumPct: round1(sink.medium),
    lowPct: round1(sink.low),
  };
}

/**
 * Stable stringify: ordena claves de objetos recursivamente para que el hash
 * sea estable frente a re-ordenamientos. Mismo enfoque que el server.
 * BigInt → string decimal (preserva precisión).
 */
function stableStringifyClient(value: unknown): string {
  return JSON.stringify(value, (_key, val) => {
    if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
      const ordered: Record<string, unknown> = {};
      for (const k of Object.keys(val).sort()) ordered[k] = (val as Record<string, unknown>)[k];
      return ordered;
    }
    if (typeof val === 'bigint') return (val as bigint).toString();
    return val;
  });
}

/**
 * Hash SHA-256 hex del payload consolidado vía Web Crypto. Equivalente al
 * `computeReportHash` server pero sin `node:crypto`. Async porque `crypto
 * .subtle.digest` lo es.
 */
async function clientComputeReportHash(payload: {
  niif: unknown;
  strategy: unknown;
  governance: unknown;
}): Promise<string> {
  const serialized = stableStringifyClient(payload);
  const buf = new TextEncoder().encode(serialized);
  const hashBuf = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Cuenta alertas técnicas del Strategy Director por severidad y findings de
 * auditoría por severidad. Compatible con campos legacy (severity literal
 * de cualquier shape). Devuelve {high, medium, low} para Slide 12.
 */
function countAlertsBySeverity(
  strategyJson: unknown,
  auditReport: { auditorResults?: Array<{ findings?: Array<{ severity?: string }> }> } | null,
): { high: number; medium: number; low: number } {
  const counts = { high: 0, medium: 0, low: 0 };

  // technicalAlerts del Strategy: severity 'red' | 'amber' | 'green'.
  const strat = strategyJson as Record<string, unknown> | null;
  const alerts = strat && Array.isArray(strat.technicalAlerts)
    ? (strat.technicalAlerts as Array<{ severity?: string }>)
    : [];
  for (const a of alerts) {
    if (a.severity === 'red') counts.high += 1;
    else if (a.severity === 'amber') counts.medium += 1;
    else if (a.severity === 'green') counts.low += 1;
  }

  // Findings de auditoría (severity 'high' | 'medium' | 'low' del schema legacy).
  if (auditReport && Array.isArray(auditReport.auditorResults)) {
    for (const r of auditReport.auditorResults) {
      if (!Array.isArray(r.findings)) continue;
      for (const f of r.findings) {
        if (f.severity === 'high') counts.high += 1;
        else if (f.severity === 'medium') counts.medium += 1;
        else if (f.severity === 'low') counts.low += 1;
      }
    }
  }
  return counts;
}

/**
 * Cuenta de auxiliares procesados — lee del campo top-level `auxiliaryCount`
 * del `PreprocessedBalance` (definido en v8-helpers.ts como número entero).
 */
function readAuxiliariesProcessed(preprocessed: unknown): number {
  if (!preprocessed || typeof preprocessed !== 'object') return 0;
  const ac = (preprocessed as Record<string, unknown>).auxiliaryCount;
  return typeof ac === 'number' ? ac : 0;
}

/**
 * Extrae el sector CIIU inferido del balance (`actividadInferida.sectorCIIU`).
 * Null si no hay inferencia o si el preprocessed es de versión previa.
 */
function readSectorCIIU(preprocessed: unknown): string | null {
  if (!preprocessed || typeof preprocessed !== 'object') return null;
  const ai = (preprocessed as Record<string, unknown>).actividadInferida;
  if (!ai || typeof ai !== 'object') return null;
  const sector = (ai as Record<string, unknown>).sectorCIIU;
  return typeof sector === 'string' ? sector : null;
}

/**
 * Extrae el reportMode del NIIF JSON (echo del orchestrator). Default
 * 'LINEA_BASE' si el JSON no lo expone (fixtures pre-F4).
 */
function readReportMode(niifJson: unknown): 'LINEA_BASE' | 'TRANSICION' | 'COMPARATIVO_COMPLETO' {
  if (!niifJson || typeof niifJson !== 'object') return 'LINEA_BASE';
  const mode = (niifJson as Record<string, unknown>).reportMode;
  if (mode === 'LINEA_BASE' || mode === 'TRANSICION' || mode === 'COMPARATIVO_COMPLETO') {
    return mode;
  }
  return 'LINEA_BASE';
}

// ─── Fuentes del informe para las superficies de salida ─────────────────────
// Auditoría 2026-09-24 (IW5a). /export, /html, /financial-audit y
// /financial-quality cruzan el informe contra el MISMO balance que usó /niif.
// Si el cliente no lo envía, /export re-deriva el balance del `rawData`
// ORIGINAL (sin los ajustes del Doctor de Datos) y rechaza el informe con 422
// por fuentes incoherentes; la auditoría y la meta-auditoría quedan "no
// verificadas".
//
// Procedencia servidor (fase 2, P1): cuando /consolidate persistió la versión
// del informe, la UI guarda su referencia (`serverVersion`) y las salidas se
// piden POR REFERENCIA: el servidor carga la versión persistida del workspace y
// no usa el informe ni las cifras que viajan en el cuerpo. Sin referencia
// (informe histórico, modo sin DB, informe editado a mano) se usa el camino
// anterior y el artefacto sale rotulado "procedencia no verificada".
// ────────────────────────────────────────────────────────────────────────────

/**
 * Campos de fuente para POST /api/financial-report/export (pipeline-flujo-07).
 * El preprocesado de /niif ya trae los ajustes aplicados; el ledger viaja con
 * él porque el servidor re-deriva el balance desde `rawData` con esos mismos
 * ajustes y exige que coincidan al centavo (niif-preproceso-33). Sin
 * preprocesado, el ledger permite re-derivarlo igual.
 */
export function exportSourceFields(
  preprocessed: unknown,
  adjustmentLedger: AdjustmentLedger | null | undefined,
): { preprocessed?: unknown; adjustmentLedger?: AdjustmentLedger } {
  const ledger = adjustmentLedger?.adjustments?.some((a) => a.status === 'applied')
    ? { adjustmentLedger }
    : {};
  if (preprocessed !== null && preprocessed !== undefined) return { preprocessed, ...ledger };
  return ledger;
}

/**
 * Cuerpo de POST /api/financial-report/export. Con versión persistida sólo
 * viajan la referencia y la presentación (el servidor ignora cualquier cifra);
 * sin ella, el informe y sus fuentes como antes.
 */
export function buildExportRequestBody(args: {
  report: BackendFinancialReport;
  rawData: string | undefined;
  preprocessed: unknown;
  adjustmentLedger: AdjustmentLedger | null | undefined;
  presentation: Record<string, unknown>;
}): Record<string, unknown> {
  const ref = readReportRef(args.report);
  if (ref) return { reportRef: ref, ...args.presentation };
  return {
    report: args.report,
    rawData: args.rawData,
    ...args.presentation,
    ...exportSourceFields(args.preprocessed, args.adjustmentLedger),
  };
}

/**
 * "Aplicar al reporte" (procedencia-R2-07): el informe editado en el navegador
 * suelta la referencia a la versión persistida (el servidor no tiene ese
 * contenido) y queda marcado como editado: las descargas no pueden imprimir
 * ese texto —el servidor produce el de las Partes desde sus cifras
 * estructuradas— y lo declaran en el artefacto; la UI lo avisa (`userEditNotice`).
 */
export function applyReportPatch(prev: BackendFinancialReport, newMd: string): BackendFinancialReport {
  return { ...markUserEdited(detachServerVersion(prev)), consolidatedReport: newMd };
}

/** Aviso visible junto a las descargas cuando el informe lleva ediciones del chat. */
export function userEditNotice(report: unknown, language: 'es' | 'en'): string | null {
  return readUserEdited(report) ? dict[language].reportProvenance.uiUserEdited : null;
}

/**
 * Fuente del HTML (pipeline-flujo-19): la versión persistida si la hay (el
 * servidor toma de ella el preprocesado), si no el preprocesado de la sesión;
 * sin ninguna, `missing` (la UI lo explica en vez de no hacer nada).
 */
export function resolveHtmlSource(
  report: unknown,
  cachedPreprocessed: unknown,
): { kind: 'ref'; ref: ReportRef } | { kind: 'preprocessed' } | { kind: 'missing' } {
  const ref = readReportRef(report);
  if (ref) return { kind: 'ref', ref };
  if (cachedPreprocessed !== null && cachedPreprocessed !== undefined) return { kind: 'preprocessed' };
  return { kind: 'missing' };
}

/**
 * `adjustmentLedger` del cuerpo de /html (niif-preproceso-33): sólo los ajustes
 * confirmados, que son los que /niif aplicó al preprocesado que se reenvía.
 */
export function htmlLedgerField(
  adjustmentLedger: AdjustmentLedger | null | undefined,
): { adjustmentLedger?: AdjustmentLedger } {
  const applied = adjustmentLedger?.adjustments?.filter((a) => a.status === 'applied') ?? [];
  return applied.length > 0 ? { adjustmentLedger: { adjustments: applied } } : {};
}

/**
 * Veredictos del informe que viajan en el cuerpo de /html. Sin referencia el
 * servidor pasa el informe por el gate de /export sin referencia y estos sólo
 * pueden endurecerlo:
 *   - acta y Parte II con `clean: false` bloquean (e2e-niif-16);
 *   - la reconciliación del analista, como en /export (procedencia-R2-03);
 *   - la emitibilidad y la validación post-render de /consolidate: se
 *     calcularon con el archivo del balance, que /html no recibe, y son las
 *     únicas que llevan los bloqueantes de su identidad (V5 razón social y NIT
 *     del encabezado, V6 DV del NIT). Sin ellas un informe que /export rechaza
 *     por V5/V6 salía en HTML.
 */
export function htmlReportVerdicts(report: BackendFinancialReport): Record<string, unknown> {
  return {
    actaQualifications: report.governance?.actaQualifications ?? null,
    strategyQualifications: report.strategicAnalysis?.strategyQualifications ?? null,
    niifReconciliation: report.niifAnalysis?.reconciliation ?? null,
    emittability: report.emittability ?? null,
    validation: report.validation ?? null,
  };
}

// Módulos compartidos con el servidor (/consolidate y /html aplican la misma
// regla); se re-exportan para los consumidores y pruebas de este componente.
export { derivePeriodBounds, foldReportQualifications };

/**
 * Cuerpo de /api/financial-quality (auditoria-calidad-11): con el preprocesado
 * la meta-auditoría verifica periodos y ecuación; sin él los declara no
 * verificados.
 */
export function buildQualityRequestBody(args: {
  report: BackendFinancialReport;
  auditReport: BackendAuditReport | null;
  /** Ausente: el de la versión persistida. */
  language?: 'es' | 'en';
  preprocessed: unknown;
  /**
   * Ledger confirmado del Doctor de Datos: el servidor re-deriva el
   * preprocesado (ya ajustado) desde sus filas con él (cross-dep P1).
   */
  adjustmentLedger?: AdjustmentLedger | null;
  /** Pide otra meta-auditoría en vez de la ya emitida (sólo por referencia). */
  regenerate?: boolean;
}): Record<string, unknown> {
  // Procedencia servidor (Parte V): con versión persistida viajan sólo
  // referencias; el servidor evalúa esa versión y la Parte IV persistida. Si
  // hay una Parte IV en pantalla que NO quedó guardada (sin `auditRef`), por
  // referencia la meta-auditoría la ignoraría y saldría calificada y exportable
  // como si no existiera: viaja por el camino anterior, con su contenido, y
  // queda sin persistir, igual que esa Parte IV.
  const ref = readReportRef(args.report);
  const unsavedAudit = !!args.auditReport && !args.auditReport.auditRef;
  if (ref && !unsavedAudit) {
    const auditRef = args.auditReport?.auditRef;
    return {
      reportRef: ref,
      language: args.language,
      ...(auditRef ? { auditRef } : {}),
      ...(args.regenerate ? { regenerate: true } : {}),
    };
  }
  return {
    report: args.report,
    auditReport: args.auditReport,
    language: args.language,
    ...(args.preprocessed !== null && args.preprocessed !== undefined
      ? { preprocessed: args.preprocessed, ...htmlLedgerField(args.adjustmentLedger) }
      : {}),
  };
}

/**
 * Cuerpo de /api/financial-audit. Con versión persistida sólo viaja la
 * referencia: el servidor audita ESA versión y guarda el resultado atado a
 * ella (Parte IV). Sin ella, el informe y su preprocesado como antes.
 */
export function buildAuditRequestBody(args: {
  report: BackendFinancialReport;
  preprocessed: unknown;
  adjustmentLedger?: AdjustmentLedger | null;
  /** Ausente: el de la versión persistida. */
  language?: 'es' | 'en';
  /** Pide otros dictámenes en vez de los ya emitidos (sólo por referencia). */
  regenerate?: boolean;
}): Record<string, unknown> {
  const ref = readReportRef(args.report);
  if (ref) return { reportRef: ref, language: args.language, ...(args.regenerate ? { regenerate: true } : {}) };
  return {
    report: args.report,
    language: args.language,
    ...(args.preprocessed !== null && args.preprocessed !== undefined
      ? { preprocessed: args.preprocessed, ...htmlLedgerField(args.adjustmentLedger) }
      : {}),
  };
}

/**
 * Campos de las Partes IV/V para /export. Con versión persistida sólo viajan
 * las referencias de resultados persistidos y COMPLETOS: uno parcial o no
 * guardado queda fuera del archivo en vez de hacer fracasar la descarga (el
 * servidor vuelve a comprobarlas contra la versión). Sin versión persistida,
 * el contenido como antes (camino no verificado).
 */
export function exportAuditFields(args: {
  report: BackendFinancialReport;
  auditReport: BackendAuditReport | null | undefined;
  qualityReport: BackendQualityAssessment | null | undefined;
}): Record<string, unknown> {
  if (!readReportRef(args.report)) {
    return { auditReport: args.auditReport ?? null, qualityReport: args.qualityReport ?? null };
  }
  const audit = args.auditReport?.auditComplete === true ? args.auditReport.auditRef : undefined;
  const quality = args.qualityReport?.qualityComplete === true ? args.qualityReport.qualityRef : undefined;
  return { ...(audit ? { auditRef: audit } : {}), ...(quality ? { qualityRef: quality } : {}) };
}

/**
 * Aviso junto a las descargas de una versión persistida: qué Partes IV/V
 * entran en el archivo y cuáles se ven en pantalla sin entrar.
 */
export function auditDownloadNotice(args: {
  report: BackendFinancialReport | null | undefined;
  auditReport: BackendAuditReport | null | undefined;
  qualityReport: BackendQualityAssessment | null | undefined;
  language: 'es' | 'en';
}): { included: string | null; excluded: string | null } {
  if (!args.report || !readReportRef(args.report)) return { included: null, excluded: null };
  const copy = dict[args.language].reportProvenance;
  const fields = exportAuditFields({ report: args.report, auditReport: args.auditReport, qualityReport: args.qualityReport });
  const included = [
    ...('auditRef' in fields ? [copy.uiAuditPartIv] : []),
    ...('qualityRef' in fields ? [copy.uiAuditPartV] : []),
  ];
  const excluded = [
    ...(args.auditReport && !('auditRef' in fields) ? [copy.uiAuditPartIv] : []),
    ...(args.qualityReport && !('qualityRef' in fields) ? [copy.uiAuditPartV] : []),
  ];
  const join = (parts: string[]) => parts.join(args.language === 'es' ? ' y ' : ' and ');
  return {
    included: included.length ? copy.uiAuditIncluded.replace('{parts}', join(included)) : null,
    excluded: excluded.length ? copy.uiAuditExcluded.replace('{parts}', join(excluded)) : null,
  };
}

// ─── Preprocesado para reanudar tras una recarga (pipeline-flujo-03) ────────
// /strategy y /governance cruzan sus cifras contra el preprocesado; sin él el
// acta con cifras de destinación se sella "CON SALVEDADES — CIFRAS SIN
// VERIFICAR". El checkpoint de localStorage sólo guarda `bindingTotals`
// (el preprocesado pesa demasiado y compartiría cuota con el reporte), así que
// lo guardamos en sessionStorage: sobrevive a la recarga del mismo tab, con el
// mismo tope que el handoff del upload. Si no cabe o el storage falla, se
// reanuda sin él y el servidor sella el acta (comportamiento conservador).
const PREPROCESSED_RESUME_KEY = 'utopia_pipeline_niif_preprocessed';

function sessionStorageOrNull(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/**
 * Guarda el preprocesado de la corrida para reanudar tras una recarga. Con él
 * viaja el ledger del Doctor de Datos (sólo los ajustes confirmados): el
 * preprocesado de /niif ya los trae aplicados y /export y /html lo re-derivan
 * con ESE ledger (niif-preproceso-33). Sin el ledger, un informe con ajustes
 * recuperado tras la recarga se rechazaba (422 "Fuentes incoherentes").
 */
export function persistPreprocessedForResume(
  conversationId: string,
  preprocessed: unknown,
  storage: Storage | null = sessionStorageOrNull(),
  adjustmentLedger: AdjustmentLedger | null | undefined = null,
): boolean {
  if (!storage || !conversationId || preprocessed === null || preprocessed === undefined) {
    return false;
  }
  try {
    const applied = adjustmentLedger?.adjustments?.filter((a) => a.status === 'applied') ?? [];
    const serialized = JSON.stringify({
      conversationId,
      preprocessed,
      ...(applied.length > 0 ? { adjustmentLedger: { adjustments: applied } } : {}),
    });
    if (serialized.length > MAX_FORWARDED_PREPROCESSED_CHARS) {
      storage.removeItem(PREPROCESSED_RESUME_KEY);
      return false;
    }
    storage.setItem(PREPROCESSED_RESUME_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

export function recallPreprocessedForResume(
  conversationId: string,
  storage: Storage | null = sessionStorageOrNull(),
): unknown {
  if (!storage || !conversationId) return null;
  try {
    const raw = storage.getItem(PREPROCESSED_RESUME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { conversationId?: unknown; preprocessed?: unknown };
    if (parsed?.conversationId !== conversationId) return null;
    return parsed.preprocessed ?? null;
  } catch {
    return null;
  }
}

/**
 * Ledger (ajustes confirmados) guardado junto al preprocesado de la misma
 * conversación; `null` si no hubo ajustes o no hay registro.
 */
export function recallAdjustmentLedgerForResume(
  conversationId: string,
  storage: Storage | null = sessionStorageOrNull(),
): AdjustmentLedger | null {
  if (!storage || !conversationId) return null;
  try {
    const raw = storage.getItem(PREPROCESSED_RESUME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { conversationId?: unknown; adjustmentLedger?: unknown };
    if (parsed?.conversationId !== conversationId) return null;
    const list = (parsed.adjustmentLedger as { adjustments?: unknown } | undefined)?.adjustments;
    if (!Array.isArray(list) || list.length === 0) return null;
    return { adjustments: list as AdjustmentLedger['adjustments'] };
  } catch {
    return null;
  }
}

/**
 * Preprocesado en caché de la sesión y el ledger con el que /niif lo produjo.
 * /export y /html (sin referencia) re-derivan ESE preprocesado con ESE ledger
 * (pipeline-flujo-07, niif-preproceso-33), así que viajan juntos en un solo
 * estado. Antes el ledger salía de la corrida en memoria o pendiente: tras una
 * regeneración con ajustes que falló en /niif (y una recarga) se mezclaba el
 * ledger nuevo con el preprocesado del informe anterior → 422 (I3-3).
 */
export interface CachedPreprocessedSource {
  preprocessed: unknown;
  /** Sólo ajustes confirmados; `null` si la corrida no tuvo ajustes. */
  adjustmentLedger: AdjustmentLedger | null;
}

export const EMPTY_CACHED_SOURCE: CachedPreprocessedSource = { preprocessed: null, adjustmentLedger: null };

export function pairCachedSource(
  preprocessed: unknown,
  adjustmentLedger: AdjustmentLedger | null | undefined,
): CachedPreprocessedSource {
  if (preprocessed === null || preprocessed === undefined) return EMPTY_CACHED_SOURCE;
  return { preprocessed, adjustmentLedger: appliedLedgerOrNull(adjustmentLedger) };
}

export function clearPreprocessedForResume(
  storage: Storage | null = sessionStorageOrNull(),
): void {
  try {
    storage?.removeItem(PREPROCESSED_RESUME_KEY);
  } catch {
    // best-effort
  }
}

// ─── Fuentes de una reanudación (I3-3) ───────────────────────────────────────
// Una reanudación (Estrategia/Gobierno sin volver a pagar el Analista NIIF)
// reenvía el preprocesado del checkpoint a /strategy y /governance, que lo
// re-derivan desde sus filas con el ledger del cuerpo, y el `rawData` a
// /consolidate, que re-deriva el balance con ese mismo ledger. Las tres fuentes
// deben ser las de la corrida que produjo el checkpoint. Antes el ledger (y el
// balance) salían del intake vigente: tras una regeneración con ajustes que
// falló en /niif, el intake traía el ledger NUEVO y el checkpoint seguía siendo
// el de la corrida anterior (sin ajustes) → 422 PREPROCESSED_MISMATCH en
// /strategy, un error que no le dice nada al usuario.
//
// El checkpoint NIIF de localStorage (pipeline-resilience) sólo guarda los
// totales vinculantes; el ledger de su corrida se guarda aquí, en otra clave de
// localStorage atada a la misma conversación, para que una reanudación tras
// una recarga (o en otra pestaña) no dependa del intake pendiente.
const NIIF_CHECKPOINT_LEDGER_KEY = 'utopia_pipeline_niif_checkpoint_ledger';

function localStorageOrNull(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Sólo los ajustes confirmados: son los que /niif aplicó al preprocesado. */
function appliedLedgerOrNull(ledger: AdjustmentLedger | null | undefined): AdjustmentLedger | null {
  const applied = ledger?.adjustments?.filter((a) => a.status === 'applied') ?? [];
  return applied.length > 0 ? { adjustments: applied } : null;
}

/**
 * Guarda el ledger de la corrida que acaba de escribir el checkpoint NIIF
 * (`null` = corrida sin ajustes: se guarda igual, para distinguirla de un
 * checkpoint sin registro) y, desde I5-6, sus opciones (`run`: provisional,
 * instrucciones y hechos excluidos) para que una reanudación tras recargar use
 * las de ESA corrida.
 */
export function saveCheckpointLedger(
  conversationId: string,
  adjustmentLedger: AdjustmentLedger | null | undefined,
  storage: Storage | null = localStorageOrNull(),
  run?: CheckpointRunOptions | null,
): boolean {
  if (!storage || !conversationId) return false;
  try {
    storage.setItem(
      NIIF_CHECKPOINT_LEDGER_KEY,
      JSON.stringify({
        conversationId,
        adjustmentLedger: appliedLedgerOrNull(adjustmentLedger),
        ...(run ? { run } : {}),
      }),
    );
    return true;
  } catch {
    try {
      storage.removeItem(NIIF_CHECKPOINT_LEDGER_KEY);
    } catch {
      /* noop */
    }
    return false;
  }
}

/**
 * Ledger guardado para el checkpoint de `conversationId`. `found: false` si no
 * hay registro de esa conversación (checkpoint anterior a este registro).
 */
export function loadCheckpointLedger(
  conversationId: string,
  storage: Storage | null = localStorageOrNull(),
): { found: true; adjustmentLedger: AdjustmentLedger | null } | { found: false } {
  if (!storage || !conversationId) return { found: false };
  try {
    const raw = storage.getItem(NIIF_CHECKPOINT_LEDGER_KEY);
    if (!raw) return { found: false };
    const parsed = JSON.parse(raw) as { conversationId?: unknown; adjustmentLedger?: unknown };
    if (parsed?.conversationId !== conversationId) return { found: false };
    const list = (parsed.adjustmentLedger as { adjustments?: unknown } | null | undefined)?.adjustments;
    if (!Array.isArray(list) || list.length === 0) return { found: true, adjustmentLedger: null };
    return { found: true, adjustmentLedger: { adjustments: list as AdjustmentLedger['adjustments'] } };
  } catch {
    return { found: false };
  }
}

export function clearCheckpointLedger(storage: Storage | null = localStorageOrNull()): void {
  try {
    storage?.removeItem(NIIF_CHECKPOINT_LEDGER_KEY);
  } catch {
    // best-effort
  }
}

/**
 * Ledger del checkpoint rehidratado tras una recarga: el registro de su
 * conversación y, sólo si no lo hay (checkpoint escrito antes de este
 * registro), el guardado junto a su preprocesado en sessionStorage. Nunca el
 * del intake pendiente, que puede ser de otra corrida.
 */
export function resolveResumeLedger(
  conversationId: string,
  local: Storage | null = localStorageOrNull(),
  session: Storage | null = sessionStorageOrNull(),
): AdjustmentLedger | null {
  const record = loadCheckpointLedger(conversationId, local);
  if (record.found) return record.adjustmentLedger;
  return recallAdjustmentLedgerForResume(conversationId, session);
}

/**
 * Balance crudo y ledger con que corre cada sub-fase. Corrida completa: los
 * del intake (lo que /niif va a procesar). Reanudación: SIEMPRE los del
 * checkpoint, coherentes con su preprocesado, aunque el intake vigente (p. ej.
 * una regeneración con ajustes que falló en /niif) traiga otros.
 */
export function resolveRunSources(
  start: 'niif' | 'strategy' | 'governance',
  intake: { rawData: string; adjustmentLedger?: AdjustmentLedger | null } | null,
  checkpoint: { rawData: string; adjustmentLedger: AdjustmentLedger | null } | null,
): { rawData: string; adjustmentLedger: AdjustmentLedger | undefined } {
  if (start === 'niif') {
    return { rawData: intake?.rawData ?? '', adjustmentLedger: intake?.adjustmentLedger ?? undefined };
  }
  return {
    rawData: checkpoint?.rawData ?? '',
    adjustmentLedger: checkpoint?.adjustmentLedger ?? undefined,
  };
}

// ─── Opciones de la corrida del checkpoint (I5-6) ────────────────────────────
// Además del balance y el ledger (I3-3), una reanudación reenvía a /strategy y
// /governance las instrucciones del usuario y los hechos excluidos, y a
// /consolidate el override "Continuar de todas formas" (`provisional`, sello
// BORRADOR). Salían del intake vigente: tras una regeneración que falló en
// /niif, la reanudación del checkpoint anterior recibía las instrucciones y
// exclusiones de OTRA corrida, y su consolidado perdía (o ganaba) el BORRADOR.
// Viajan con el checkpoint: en memoria (`checkpointRef`) y en el registro de
// localStorage del checkpoint NIIF (`saveCheckpointLedger`).

/** Opciones de una corrida que su checkpoint conserva para reanudarla. */
export interface CheckpointRunOptions {
  /** Override provisional activo de la corrida; `null` si no lo hubo. */
  provisional: ProvisionalFlag | null;
  instructions: string | null;
  excludedFactIds: string[];
}

/** Opciones de la corrida que arranca con `intake`. */
export function runOptionsOf(intake: NiifRunIntake | null | undefined): CheckpointRunOptions {
  return {
    provisional: intake?.provisional?.active === true ? intake.provisional : null,
    instructions: intake?.specialInstructions ?? null,
    excludedFactIds: [...(intake?.excludedFactIds ?? [])],
  };
}

/**
 * Opciones con que corre cada sub-fase. Corrida completa: las del intake.
 * Reanudación: las del checkpoint. Sólo un checkpoint sin opciones (registro
 * escrito antes de I5-6) cae a las del intake, como antes.
 */
export function resolveRunOptions(
  start: 'niif' | 'strategy' | 'governance',
  intake: NiifRunIntake | null,
  checkpoint: { run?: CheckpointRunOptions | null } | null,
): CheckpointRunOptions {
  if (start !== 'niif' && checkpoint?.run) return checkpoint.run;
  return runOptionsOf(intake);
}

/**
 * Opciones guardadas con el checkpoint de `conversationId`; `null` si no hay
 * registro de esa conversación o es anterior a I5-6. Un campo ilegible se
 * descarta (sin provisional, sin instrucciones, sólo los ids de texto).
 */
export function loadCheckpointRunOptions(
  conversationId: string,
  storage: Storage | null = localStorageOrNull(),
): CheckpointRunOptions | null {
  if (!storage || !conversationId) return null;
  try {
    const raw = storage.getItem(NIIF_CHECKPOINT_LEDGER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { conversationId?: unknown; run?: unknown };
    if (parsed?.conversationId !== conversationId) return null;
    const run = parsed.run as { provisional?: unknown; instructions?: unknown; excludedFactIds?: unknown } | undefined;
    if (!run || typeof run !== 'object') return null;
    const flag = run.provisional as { active?: unknown; reason?: unknown } | null | undefined;
    return {
      provisional:
        flag && typeof flag === 'object' && flag.active === true
          ? { active: true, reason: typeof flag.reason === 'string' ? flag.reason : '' }
          : null,
      instructions: typeof run.instructions === 'string' ? run.instructions : null,
      excludedFactIds: Array.isArray(run.excludedFactIds)
        ? run.excludedFactIds.filter((id): id is string => typeof id === 'string')
        : [],
    };
  } catch {
    return null;
  }
}

// ─── Intake de la corrida y cuerpo de /niif ──────────────────────────────────
// Del Doctor de Datos al pipeline (cross-dep I1-4): el ajuste confirmado viaja
// con su `period` desde el ledger del chat hasta `adjustmentLedger` del cuerpo
// de /niif. Estas funciones puras son el único camino de ese traspaso (las usan
// la regeneración con ajustes y `runPipeline`) para poder probarlo de punta a
// punta sin montar el componente.

/**
 * Intake con los campos runtime que agregan el Doctor de Datos
 * (`adjustmentLedger`) y el override "Continuar de todas formas"
 * (`provisional`). No están en `NiifReportIntake`: viajan sólo en memoria y en
 * la corrida pendiente persistida.
 */
export type NiifRunIntake = NiifReportIntake & {
  provisional?: ProvisionalFlag;
  adjustmentLedger?: AdjustmentLedger;
};

/**
 * Ledger confirmado acumulado de las sesiones del Doctor de Datos (I5-9). Cada
 * error de /niif abre una sesión nueva del Doctor (`repairConvId` se reinicia:
 * la telemetría agrupa por error), y la regeneración sustituía el ledger por
 * los `applied` de la ÚLTIMA sesión: los ajustes que el usuario confirmó en una
 * sesión anterior desaparecían del informe. Se acumulan los confirmados de la
 * corrida vigente y los nuevos, sin duplicar por id (la versión más reciente
 * del mismo ajuste gana, en su posición original). Sólo `applied`.
 */
export function mergeConfirmedAdjustments(
  prior: readonly Adjustment[] | null | undefined,
  next: readonly Adjustment[],
): Adjustment[] {
  const byId = new Map<string, Adjustment>();
  for (const a of [...(prior ?? []), ...next]) {
    if (a?.status === 'applied') byId.set(a.id, a);
  }
  return Array.from(byId.values());
}

/**
 * Intake de la regeneración con los ajustes confirmados en el Doctor. Los
 * ajustes pasan tal cual (con su `period`) y se ACUMULAN con los que la
 * corrida vigente ya aplicaba (`mergeConfirmedAdjustments`, I5-9); aplicar
 * ajustes reales sustituye al override provisional, que se limpia.
 */
export function buildRegenerationIntake(
  input: NiifReportIntake,
  applied: Adjustment[],
): NiifRunIntake {
  const prior = (input as NiifRunIntake).adjustmentLedger?.adjustments;
  return {
    ...input,
    adjustmentLedger: { adjustments: mergeConfirmedAdjustments(prior, applied) },
    provisional: undefined,
  };
}

/**
 * `company` del cuerpo de /niif. ITEM 5 ORDEN DE CIERRE: T.P. y C.C. viajan si
 * el intake los trae (lectura defensiva: `CompanyMetadata` todavía no los
 * declara). El régimen de renta viaja siempre (`null` sin dato): /niif lo
 * valida con `companyInfoSchema` y el contexto que devuelve lo lleva a
 * /consolidate y al gate de emitibilidad.
 */
export function buildNiifCompanyBody(intake: NiifReportIntake): Record<string, unknown> {
  const companyExt = intake.company as NiifReportIntake['company'] & {
    legalRepresentativeId?: string;
    fiscalAuditorTp?: string;
    accountantTp?: string;
  };
  return {
    name: intake.company.name,
    nit: intake.company.nit,
    entityType: intake.company.entityType,
    sector: intake.company.sector,
    city: intake.company.city,
    legalRepresentative: intake.company.legalRepresentative,
    legalRepresentativeId: companyExt.legalRepresentativeId,
    fiscalAuditor: intake.company.fiscalAuditor,
    fiscalAuditorTp: companyExt.fiscalAuditorTp,
    accountant: intake.company.accountant,
    accountantTp: companyExt.accountantTp,
    niifGroup: intake.niifGroup,
    fiscalPeriod: intake.fiscalPeriod,
    comparativePeriod: intake.comparativePeriod,
    // auditoria-calidad-31: sin dato viaja `null` y el gate exige V10 como en
    // el régimen ordinario (conservador).
    regimenTributario: normalizeRegimenTributario(intake.company.regimenTributario),
  };
}

/**
 * Cuerpo de POST /api/financial-report/niif para una corrida completa. El
 * ledger viaja sólo si trae ajustes; el preprocesado del upload, sólo si el
 * handoff lo encontró para este mismo `rawData` (ingesta-01).
 */
export function buildNiifRequestBody(args: {
  intake: NiifRunIntake;
  language: 'es' | 'en';
  uploadPreprocessed?: unknown;
}): Record<string, unknown> {
  const { intake } = args;
  const body: Record<string, unknown> = {
    rawData: intake.rawData,
    company: buildNiifCompanyBody(intake),
    language: args.language,
    instructions: intake.specialInstructions,
    ...(intake.provisional ? { provisional: intake.provisional } : {}),
  };
  if (intake.adjustmentLedger?.adjustments?.length) {
    body.adjustmentLedger = intake.adjustmentLedger;
  }
  if (intake.excludedFactIds?.length) {
    body.excludedFactIds = intake.excludedFactIds;
  }
  if (args.uploadPreprocessed !== null && args.uploadPreprocessed !== undefined) {
    body.preprocessed = args.uploadPreprocessed;
  }
  return body;
}

// Ensamblaje del consolidado. El Markdown lo construye el módulo compartido
// `buildConsolidatedReportMarkdown` (mismo texto que arma el servidor). Los
// gates post-render (`validateConsolidatedReport` + `auditReportEmittable`
// completo, con V8/V9/V10/V15 sobre el texto) corren en servidor:
// `/api/financial-report/consolidate` (pipeline-flujo-16). Antes el cliente
// ensamblaba el consolidado sin ninguno de ellos y el único lugar donde
// corrían era el orchestrator legacy, sin llamador en la UI.
function buildClientConsolidatedReport(
  company: CompanyInfo,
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

interface ServerConsolidation {
  /** `null` si el servidor no respondió: se conserva el ensamblado local. */
  consolidatedReport: string | null;
  validation: ReportValidationResult;
  emittability: ReportEmittabilityState | null;
  /**
   * Informe final ensamblado por el servidor (procedencia servidor, P1): las
   * tres partes, el consolidado, los veredictos plegados y el snapshot
   * fiscal/Âncora calculados desde el balance re-derivado. `null` si no llegó.
   */
  report: BackendFinancialReport | null;
  /** Procedencia de la versión persistida; `null` si no se persistió. */
  provenance: ReportProvenance | null;
}

/**
 * Cuerpo de POST /api/financial-report/consolidate. Viajan las tres partes
 * completas (`reportParts`: Markdown, JSON y veredictos) para que el servidor
 * persista la versión del informe; sus textos se leen de `fullContent`.
 */
export function buildConsolidationRequestBody(args: {
  rawData: string;
  company: CompanyInfo;
  language: 'es' | 'en';
  niifResult: NiifAnalysisResult;
  strategyResult: StrategicAnalysisResult;
  governanceResult: GovernanceResult;
  adjustmentLedger?: AdjustmentLedger;
  /**
   * Override del Doctor de Datos ("Continuar de todas formas",
   * pipeline-flujo-21): con `active` el servidor marca BORRADOR el
   * consolidado, la versión persistida y el sello de procedencia.
   */
  provisional?: ProvisionalFlag | null;
}): Record<string, unknown> {
  return {
    rawData: args.rawData,
    company: args.company,
    language: args.language,
    reportParts: {
      niifAnalysis: args.niifResult,
      strategicAnalysis: args.strategyResult,
      governance: args.governanceResult,
    },
    ...(args.adjustmentLedger?.adjustments?.length
      ? { adjustmentLedger: args.adjustmentLedger }
      : {}),
    ...(args.provisional?.active ? { provisional: args.provisional } : {}),
  };
}

/**
 * Pide al servidor el consolidado validado. Si el paso no se pudo ejecutar
 * (red, 4xx/5xx), el informe queda con `validation.ok = false` y un motivo
 * explícito: sin gates post-render no se ofrece para descarga (política
 * conservadora — nunca "validado" por omisión). Devuelve `null` si la corrida
 * se abortó.
 */
async function runServerConsolidation(args: {
  rawData: string;
  company: CompanyInfo;
  language: 'es' | 'en';
  niifResult: NiifAnalysisResult;
  strategyResult: StrategicAnalysisResult;
  governanceResult: GovernanceResult;
  adjustmentLedger?: AdjustmentLedger;
  provisional?: ProvisionalFlag | null;
  signal: AbortSignal;
}): Promise<ServerConsolidation | null> {
  try {
    const result = await fetchJSONWithRetry<{
      consolidatedReport: string;
      validation: ReportValidationResult;
      emittability: ReportEmittabilityState | null;
      report?: BackendFinancialReport;
      reportRef?: ReportRef;
      provenance?: ReportProvenance & { status?: string };
    }>(
      '/api/financial-report/consolidate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildConsolidationRequestBody(args)),
        signal: args.signal,
      },
      { retries: 2, backoffMs: [1000, 3000] },
    );
    const persisted =
      result.reportRef && result.provenance?.status === 'persisted'
        ? readServerVersion({ serverVersion: { ...result.provenance, ...result.reportRef } })
        : null;
    return {
      consolidatedReport: result.consolidatedReport,
      validation: result.validation,
      emittability: result.emittability ?? null,
      report: result.report ?? null,
      provenance: persisted,
    };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return null;
    const detail = err instanceof Error ? err.message : String(err);
    return {
      consolidatedReport: null,
      validation: {
        ok: false,
        errors: [
          args.language === 'es'
            ? `No se pudo ejecutar la validación post-render en el servidor (${detail.slice(0, 200)}). El informe no se ofrece para descarga hasta validarlo; vuelva a generarlo.`
            : `Server post-render validation could not run (${detail.slice(0, 200)}). The report is not offered for download until validated; regenerate it.`,
        ],
        warnings: [],
      },
      emittability: null,
      report: null,
      provenance: null,
    };
  }
}

// Stubs vacíos para `strategicAnalysis` y `governance` cuando se construye el
// checkpoint parcial post-NIIF. El tipo `BackendFinancialReport` exige ambos
// campos; los stubs permiten que el localStorage roundtrip funcione sin
// cambiar el contrato. La UI sabe que el reporte está incompleto vía
// `pipelineState.phase2Error` / banner explícito.
function emptyStrategy(): StrategicAnalysisResult {
  return {
    kpiDashboard: '',
    breakEvenAnalysis: '',
    projectedCashFlow: '',
    strategicRecommendations: '',
    fullContent: '',
  };
}
function emptyGovernance(): GovernanceResult {
  return {
    financialNotes: '',
    shareholderMinutes: '',
    fullContent: '',
  };
}

// ---------------------------------------------------------------------------
// Auditoría Parte IV — helper
// ---------------------------------------------------------------------------
// Auditoría 2026-09-24 (auditoria-calidad-07). En mayo de 2026 la auditoría se
// disparaba en paralelo con Estrategia→Gobierno sobre un informe sólo NIIF
// (Partes II/III vacías) y sin preprocesado: el Dictamen 3 no veía el acta,
// el Dictamen 2 no veía el análisis de Estrategia y el contexto determinista
// del preprocesador nunca llegaba. La spec v2.1 Parte IV exige los dictámenes
// "después de generar las Partes I, II y III". Ahora el helper recibe el
// informe completo (con reconciliación / validación / emitibilidad, que el
// servidor lee del cuerpo crudo y sólo pueden degradar la opinión) y el
// preprocesado de /niif; el caller lo invoca tras Gobierno.
//
// La función devuelve `{ ok, value, error }` para que el caller la
// pueda awaitear sin try/catch envolvente — el flujo del pipeline ya
// maneja `phase2Error` como warning no-bloqueante.
// ---------------------------------------------------------------------------
interface ParallelAuditCallbacks {
  onAuditorStarted: (domain: string) => void;
  onAuditorComplete: (domain: AuditDomain) => void;
  onAllAuditorsComplete: () => void;
  onFindings: (counts: Record<string, number>) => void;
}

type ParallelAuditOutcome =
  | { ok: true; value: BackendAuditReport | null }
  | { ok: false; error: string };

export async function runAuditInBackground(args: {
  /** Informe completo (Partes I-III) ya consolidado y validado. */
  report: BackendFinancialReport;
  /** `context.preprocessed` de /niif; `null` si no está disponible. */
  preprocessed: unknown;
  /** Ledger con el que /niif ajustó ese preprocesado (el servidor lo re-deriva). */
  adjustmentLedger?: AdjustmentLedger | null;
  /** Ausente: el de la versión persistida. */
  language?: 'es' | 'en';
  signal: AbortSignal;
  callbacks: ParallelAuditCallbacks;
  regenerate?: boolean;
  /** Veces que vuelve a pedir un resultado que otra solicitud sigue generando. */
  inProgressRetries?: number;
}): Promise<ParallelAuditOutcome> {
  let res: Response;
  try {
    res = await fetchSSEWithRetry('/api/financial-audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Stream': 'true' },
      body: JSON.stringify(buildAuditRequestBody(args)),
      signal: args.signal,
      // Repetir una regeneración perdida emitiría un tercer resultado.
    }, args.regenerate ? { retries: 0 } : undefined);
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return { ok: true, value: null };
    return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return {
      ok: false,
      error: `Auditoría falló (HTTP ${res.status}): ${body.slice(0, 300)}`,
    };
  }

  const box: { value: BackendAuditReport | null } = { value: null };
  let inProgress = false;
  try {
    await consumeSSE(res, args.signal, {
      progress: (raw) => {
        const evt = raw as AuditProgressEvent;
        if (evt.type === 'auditor_start') {
          args.callbacks.onAuditorStarted(evt.domain);
        } else if (evt.type === 'auditor_complete' || evt.type === 'auditor_failed') {
          args.callbacks.onAuditorComplete(evt.domain as AuditDomain);
        }
      },
      result: (raw) => {
        box.value = raw as BackendAuditReport;
      },
      error: (raw) => {
        const { detail, code } = raw as { detail?: string; code?: string };
        inProgress = code === AUDIT_IN_PROGRESS;
        throw new Error(detail || 'Error en auditoría');
      },
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return { ok: true, value: null };
    const left = args.inProgressRetries ?? 2;
    if (inProgress && left > 0) {
      // Sin `regenerate`: lo que termine de emitir la otra solicitud ya es nuevo.
      await new Promise((resolve) => setTimeout(resolve, AUDIT_IN_PROGRESS_DELAY_MS));
      if (args.signal.aborted) return { ok: true, value: null };
      return runAuditInBackground({ ...args, regenerate: false, inProgressRetries: left - 1 });
    }
    return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
  }

  if (box.value) {
    const findingCounts: Record<string, number> = {};
    for (const r of box.value.auditorResults) {
      findingCounts[r.domain] = r.findings.length;
    }
    args.callbacks.onFindings(findingCounts);
    args.callbacks.onAllAuditorsComplete();
  }
  return { ok: true, value: box.value };
}

/**
 * "Regenerar" sobre resultados ya emitidos. Si la Parte IV en pantalla es
 * reutilizada se emiten otros dictámenes, y la meta-auditoría, si la había, se
 * hace sobre ellos (la anterior leyó otra Parte IV; si falla queda en null). Si
 * la reutilizada es sólo la Parte V, se regenera sólo ella.
 */
export async function regenerateAudits(args: {
  report: BackendFinancialReport;
  auditReport: BackendAuditReport | null;
  qualityReport: BackendQualityAssessment | null;
  signal: AbortSignal;
}): Promise<{
  auditReport: BackendAuditReport | null;
  qualityReport: BackendQualityAssessment | null;
  error: string | null;
}> {
  // Sin `language`: el servidor usa el de la versión, no el actual de la UI.
  let audit = args.auditReport;
  const renewAudit = audit !== null && isReusedAuditResult(audit);
  if (renewAudit) {
    const outcome = await runAuditInBackground({
      report: args.report,
      preprocessed: null,
      signal: args.signal,
      regenerate: true,
      callbacks: { onAuditorStarted() {}, onAuditorComplete() {}, onAllAuditorsComplete() {}, onFindings() {} },
    });
    if (!outcome.ok || !outcome.value) {
      return { auditReport: audit, qualityReport: args.qualityReport, error: outcome.ok ? 'la solicitud terminó sin resultado.' : outcome.error };
    }
    audit = outcome.value;
  }
  if (!args.qualityReport) return { auditReport: audit, qualityReport: null, error: null };
  try {
    const qualityReport = await fetchJSONWithRetry<BackendQualityAssessment>('/api/financial-quality', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildQualityRequestBody({
        report: args.report, auditReport: audit, preprocessed: null,
        regenerate: !renewAudit,
      })),
      signal: args.signal,
    }, renewAudit ? undefined : { retries: 0 });
    return { auditReport: audit, qualityReport, error: null };
  } catch (err) {
    return {
      auditReport: audit,
      qualityReport: renewAudit ? null : args.qualityReport,
      error: err instanceof Error ? err.message : 'Error desconocido',
    };
  }
}

function splitReportIntoSections(markdown: string): ReportSection[] {
  if (!markdown) return [];
  const lines = markdown.split('\n');
  const sections: ReportSection[] = [];
  let currentTitle: string | null = null;
  let currentLines: string[] = [];
  let order = 0;

  const pushCurrent = () => {
    if (currentTitle !== null) {
      sections.push({
        id: `sec-${order}`,
        title: currentTitle || `Sección ${order + 1}`,
        content: currentLines.join('\n').trim(),
        order,
      });
      order += 1;
    }
  };

  for (const line of lines) {
    const h1 = line.match(/^#\s+(.+)$/);
    const h2 = line.match(/^##\s+(.+)$/);
    const heading = h1?.[1] ?? h2?.[1];
    if (heading) {
      pushCurrent();
      currentTitle = heading.trim();
      currentLines = [line];
    } else {
      if (currentTitle === null) {
        currentTitle = '';
        currentLines = [];
      }
      currentLines.push(line);
    }
  }
  pushCurrent();
  return sections.filter((s) => s.content.length > 0);
}

// ─── ReportViewer ───────────────────────────────────────────────────────────
// Props:
// - content / sections: prosa renderizable (existente).
// - report / rawData / company: reporte backend + data cruda para Excel
//   export y chat de seguimiento.
// - conversationId: id estable del reporte (persistencia).
// - onReset: resetea el estado del pipeline al padre (Nuevo Reporte).
// - onPatchReport: mutador del markdown consolidado + sections viewer.
// - initialTurns / onTurnsChange: persistencia del chat de seguimiento.

interface ReportViewerProps {
  content: string;
  sections: ReportSection[];
  report?: BackendFinancialReport;
  rawData?: string;
  company?: CompanyInfo;
  language: 'es' | 'en';
  conversationId?: string;
  initialTurns?: ReportIterationTurn[];
  /**
   * Reporte completo de auditoría (4 auditores) si el usuario activó la
   * Fase 2. Reenviado al endpoint /api/financial-report/export para que
   * el PDF editorial incluya AuditFindingsPage.
   */
  auditReport?: BackendAuditReport | null;
  /**
   * Reporte completo de meta-auditoría de calidad si el usuario activó la
   * Fase 3. Habilita QualityMetaAuditPage en el PDF editorial.
   */
  qualityReport?: BackendQualityAssessment | null;
  /**
   * Toggle del intake (10 entregables destildables). Se reenvía al export
   * endpoint para que EditorialReportDoc omita las páginas correspondientes.
   * Si null/undefined → el PDF incluye TODO (default histórico).
   */
  outputOptions?: NiifReportIntake['outputOptions'] | null;
  /**
   * `context.preprocessed` de /niif (ya con los ajustes del Doctor de Datos).
   * /export compone las superficies deterministas con ESTE balance y cruza el
   * informe contra sus anclas (pipeline-flujo-07).
   */
  preprocessed?: unknown;
  /** Ledger de ajustes del intake: respaldo cuando no hay `preprocessed`. */
  adjustmentLedger?: AdjustmentLedger | null;
  onReset?: () => void;
  onPatchReport?: (newConsolidatedMarkdown: string) => void;
  /** Regenera las Partes IV/V ya emitidas; devuelve el detalle del error, o null. */
  onRegenerateAudits?: () => Promise<string | null>;
  onTurnsChange?: (turns: ReportIterationTurn[]) => void;
  /**
   * Markdown del reporte ORIGINAL — capturado por el host antes de regenerar
   * con adjustments. Si esta presente, el viewer muestra un toggle "Ver
   * cambios" que abre `<ReportDiff>` comparando original vs `content`.
   */
  originalContent?: string | null;
  /**
   * Codigos PUC afectados por adjustments (vienen del adjustment ledger).
   * Se pasan al `<ReportDiff>` para subrayar las lineas que los mencionan.
   */
  affectedAccounts?: string[];
  // ─── Wave 4.F8 — Editor Jefe HTML (cap-stone visual) ────────────────────
  /** Disparador del agente HTML 1+1 v8.1. Undefined si el host no lo quiere ofrecer. */
  onGenerateHtml?: () => void;
  /** True mientras corre la generación — el botón se muestra disabled + spinner. */
  isGeneratingHtml?: boolean;
  /** True cuando ya existe un HTML generado — el botón cambia a "Ver HTML". */
  htmlReady?: boolean;
  /** Abre el viewer del HTML existente sin re-generar. */
  onShowHtml?: () => void;
  /** Error de la última corrida de HTML — se muestra como banner inline. */
  htmlError?: string | null;
  /** Pide el dictamen de revisoría fiscal; `null` si este informe no lo admite. */
  onFiscalOpinion?: (() => void) | null;
  /** Comprobaciones del informe, debajo del título. */
  checks: ReactNode;
}

function ReportViewer({
  content,
  sections,
  report,
  rawData,
  company,
  language,
  conversationId,
  initialTurns,
  auditReport,
  qualityReport,
  outputOptions,
  preprocessed,
  adjustmentLedger,
  onReset,
  onPatchReport,
  onRegenerateAudits,
  onTurnsChange,
  originalContent,
  affectedAccounts,
  onGenerateHtml,
  isGeneratingHtml,
  htmlReady,
  onShowHtml,
  htmlError,
  onFiscalOpinion,
  checks,
}: ReportViewerProps) {
  const reducedMotion = useReducedMotion();
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'done' | 'error'>('idle');
  const [showDiff, setShowDiff] = useState(false);
  // Solo se ofrece el diff si el host capturo un reporte original distinto
  // del actual. Trim guard cubre el caso de tabs en blanco / saltos triviales.
  const hasDiff =
    typeof originalContent === 'string' &&
    originalContent.trim().length > 0 &&
    originalContent !== content;

  const scrollToSection = useCallback((sectionId: string) => {
    setActiveSection(sectionId);
    const el = document.getElementById(`report-section-${sectionId}`);
    if (el) el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  }, [reducedMotion]);

  // ─── Descargar Excel ─────────────────────────────────────────────────────
  // POST /api/financial-report/export con { report, rawData } — el endpoint
  // responde con un .xlsx binario (Content-Disposition: attachment).
  /**
   * Salvedades del reconciliador determinista de anclas (2026-08).
   *
   * Cuando la reconciliación no cierra, el informe lleva el sello "REPORTE CON
   * SALVEDADES" en el cuerpo y NO se ofrece como descargable. El motivo de que
   * el bloqueo viva aquí y no en un banner: la auditoría integral verificó que
   * los eventos SSE `warning` mueren en el navegador sin handler, así que la
   * única señal que el usuario no puede pasar por alto es que el botón no esté.
   */
  // pipeline-flujo-14 / -16: el mismo gate cubre además el informe INCOMPLETO
  // (Partes II/III vacías tras un fallo de Estrategia/Gobierno) y los gates
  // post-render del servidor (validation / emittability de /consolidate).
  const exportBlock = resolveReportExportBlock(report);
  const downloadsBlocked = exportBlock !== null;
  const handleDownloadExcel = useCallback(async () => {
    if (!report || isExportingExcel || downloadsBlocked) return;
    setIsExportingExcel(true);
    setExportError(null);
    try {
      const res = await fetch('/api/financial-report/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Con versión persistida viaja sólo la referencia (P1); sin ella, el
        // informe y sus fuentes (procedencia no verificada).
        body: JSON.stringify(
          buildExportRequestBody({
            report,
            rawData,
            preprocessed,
            adjustmentLedger,
            // e2e-niif2-05: el idioma viaja como en el PDF (sin él el
            // servidor usa el de la versión persistida). Con versión
            // persistida, el libro incluye las Partes IV/V por referencia.
            presentation: {
              language,
              ...(readReportRef(report) ? exportAuditFields({ report, auditReport, qualityReport }) : {}),
            },
          }),
        ),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}${errBody ? ' — ' + errBody.slice(0, 200) : ''}`);
      }

      // Extraer nombre sugerido del header (si existe).
      const disposition = res.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="?([^"]+)"?/);
      const filename = match?.[1] || `Reporte_Financiero_1mas1_${Date.now()}.xlsx`;

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExportError(fileReceiptNotice(res.headers, language));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error desconocido';
      setExportError(
        language === 'es'
          ? `No se pudo generar el Excel: ${msg}`
          : `Could not generate Excel: ${msg}`,
      );
    } finally {
      setIsExportingExcel(false);
    }
  }, [report, rawData, preprocessed, adjustmentLedger, isExportingExcel, language, downloadsBlocked, auditReport, qualityReport]);

  // ─── Exportar PDF ────────────────────────────────────────────────────────
  // POST /api/financial-report/export con { report, rawData, company,
  // language, format:'pdf-elite' } — el endpoint reutiliza el reporte que el
  // cliente ya tiene en estado (fast-path: sin re-correr los 3 agentes) y
  // responde con un .pdf editorial multipágina.
  //
  // Antes este botón llamaba window.print() y solo imprimía la primera página
  // porque el contenedor `flex-1 overflow-y-auto` ancestro hijacka el viewport
  // de impresión. Renderizar server-side con @react-pdf/renderer elimina ese
  // problema porque las páginas las define el documento, no el browser.
  const handleExportPdf = useCallback(async () => {
    // Mismo gate que el Excel. El sello "REPORTE CON SALVEDADES" declara que la
    // reconciliación contra el balance preprocesado NO cerró: el informe no es
    // firmable tal como está, y el formato de salida no cambia ese hecho.
    // Auditoría 2026-08 (item 9): el PDF editorial se descargaba igual, de modo
    // que el mismo entregable quedaba bloqueado en .xlsx y disponible en .pdf.
    if (!report || isExportingPdf || downloadsBlocked) return;
    setIsExportingPdf(true);
    setExportError(null);
    try {
      const res = await fetch('/api/financial-report/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          buildExportRequestBody({
            report,
            rawData,
            // Mismo balance (ajustado) que usó /niif — pipeline-flujo-07.
            preprocessed,
            adjustmentLedger,
            presentation: {
              company,
              language,
              // Fase 2/3 — con versión persistida, sólo referencias de
              // resultados persistidos y completos; sin ella, el contenido
              // (procedencia no verificada). Sin resultado, la página se omite.
              ...exportAuditFields({ report, auditReport, qualityReport }),
              // Toggle de los 10 entregables del intake. Si undefined el PDF
              // incluye todo (default). Si presente, EditorialReportDoc gatea
              // cada página según el flag correspondiente.
              outputOptions: outputOptions ?? null,
              format: 'pdf-elite',
            },
          }),
        ),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}${errBody ? ' — ' + errBody.slice(0, 200) : ''}`);
      }

      const disposition = res.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="?([^"]+)"?/);
      const filename = match?.[1] || `Reporte_Editorial_${Date.now()}.pdf`;

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExportError(fileReceiptNotice(res.headers, language));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error desconocido';
      setExportError(
        language === 'es'
          ? `No se pudo generar el PDF: ${msg}`
          : `Could not generate PDF: ${msg}`,
      );
    } finally {
      setIsExportingPdf(false);
    }
  }, [report, rawData, company, language, auditReport, qualityReport, outputOptions, preprocessed, adjustmentLedger, isExportingPdf, downloadsBlocked]);

  // ─── Copiar Markdown ─────────────────────────────────────────────────────
  // Preferimos navigator.clipboard; fallback a textarea + execCommand.
  const handleCopy = useCallback(async () => {
    const markdown =
      report?.consolidatedReport ||
      (sections.length > 0 ? sections.map((s) => s.content).join('\n\n') : content);
    if (!markdown) return;

    const showDone = () => {
      setCopyState('done');
      window.setTimeout(() => setCopyState('idle'), 1500);
    };

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(markdown);
        showDone();
        return;
      }
    } catch {
      // fallback abajo
    }

    try {
      const ta = document.createElement('textarea');
      ta.value = markdown;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showDone();
    } catch {
      setCopyState('error');
      window.setTimeout(() => setCopyState('idle'), 1500);
    }
  }, [report, sections, content]);

  // ─── Nuevo reporte ────────────────────────────────────────────────────────
  const handleReset = useCallback(() => {
    onReset?.();
  }, [onReset]);

  const es = language === 'es';
  const copyLabel =
    copyState === 'done'
      ? es ? 'Texto copiado' : 'Text copied'
      : copyState === 'error'
        ? es ? 'No se pudo copiar' : 'Copy failed'
        : es ? 'Copiar texto' : 'Copy text';
  const auditNotice = auditDownloadNotice({ report, auditReport, qualityReport, language });
  const editNotice = userEditNotice(report, language);
  const version = report ? readServerVersion(report) : null;
  const provenance = dict[language].reportProvenance;
  const notes = [
    ...(report
      ? [
          {
            'data-provenance': version ? 'verified' : 'unverified',
            text: version
              ? provenance.uiVerified.replace('{reportId}', version.reportId)
              : provenance.uiUnverified,
          },
        ]
      : []),
    ...(editNotice ? [{ 'data-user-edited': 'true', text: editNotice }] : []),
    ...(auditNotice.included
      ? [{ 'data-audit-download': 'included', text: auditNotice.included }]
      : []),
    ...(auditNotice.excluded
      ? [{ 'data-audit-download': 'excluded', text: auditNotice.excluded }]
      : []),
  ];

  return (
    <div data-lenis-prevent className="report-viewer-root styled-scrollbar h-full overflow-y-auto">
      {/* Al imprimir queda sólo el texto del informe. */}
      <style jsx global>{`
        @media print {
          @page {
            size: A4;
            margin: 1.5cm;
          }
          html,
          body {
            background: #ffffff !important;
          }
          #chat-sidebar,
          header[role='banner'],
          .report-action-bar,
          .report-toc,
          .report-followup,
          .no-print {
            display: none !important;
          }
          .report-viewer-root {
            height: auto !important;
            display: block !important;
          }
          .report-prose-root {
            max-width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
            overflow: visible !important;
          }
          .report-prose-root .prose {
            color: #000 !important;
            font-size: 11pt !important;
          }
        }
      `}</style>

      <div className="mx-auto w-full max-w-[1240px] px-5 pb-20 pt-8 md:px-9">
        <SectionHeader
          titleAs="h1"
          title={es ? 'Informe NIIF' : 'IFRS report'}
          subtitle={
            company
              ? es
                ? `${company.name}, periodo ${company.fiscalPeriod || 'N/D'}`
                : `${company.name}, period ${company.fiscalPeriod || 'N/D'}`
              : undefined
          }
          className="no-print"
        />

        <div className="no-print">{checks}</div>

        <div className="report-action-bar mt-6 flex flex-wrap items-center gap-2">
          <Button
            onClick={handleExportPdf}
            loading={isExportingPdf}
            disabled={!report || downloadsBlocked}
          >
            {isExportingPdf
              ? es ? 'Preparando PDF…' : 'Preparing PDF…'
              : es ? 'Descargar PDF' : 'Download PDF'}
          </Button>
          <Button
            variant="secondary"
            onClick={handleDownloadExcel}
            loading={isExportingExcel}
            disabled={!report || downloadsBlocked}
          >
            {isExportingExcel
              ? es ? 'Preparando Excel…' : 'Preparing Excel…'
              : es ? 'Descargar Excel' : 'Download Excel'}
          </Button>
          {/* El HTML editorial reproduce las mismas cifras que el Excel y el
              PDF: un informe con bloqueos no se emite en ningún formato. */}
          {onGenerateHtml && (
            <Button
              variant="secondary"
              onClick={htmlReady && onShowHtml ? onShowHtml : onGenerateHtml}
              loading={isGeneratingHtml}
              disabled={!report || downloadsBlocked}
            >
              {isGeneratingHtml
                ? es ? 'Preparando versión HTML…' : 'Preparing HTML version…'
                : htmlReady
                  ? es ? 'Ver versión HTML' : 'View HTML version'
                  : es ? 'Generar versión HTML' : 'Generate HTML version'}
            </Button>
          )}
          {onFiscalOpinion !== undefined && (
            <Button
              variant="secondary"
              onClick={onFiscalOpinion ?? undefined}
              disabled={!onFiscalOpinion || downloadsBlocked}
              aria-describedby="fiscal-opinion-hint"
            >
              {dict[language].fiscalOpinion.action}
            </Button>
          )}
          {hasDiff && (
            <Button
              variant="ghost"
              onClick={() => setShowDiff((s) => !s)}
              aria-expanded={showDiff}
              aria-controls="report-diff-panel"
            >
              {showDiff
                ? es ? 'Ocultar cambios' : 'Hide changes'
                : es ? 'Ver cambios' : 'View changes'}
            </Button>
          )}
          <Button variant="ghost" onClick={handleCopy}>
            <span aria-live="polite">{copyLabel}</span>
          </Button>
          <Button variant="ghost" onClick={handleReset} disabled={!onReset}>
            {es ? 'Nuevo informe' : 'New report'}
          </Button>
        </div>
        {onFiscalOpinion !== undefined && (
          <p id="fiscal-opinion-hint" className="no-print mt-2 max-w-3xl text-xs text-n-700">
            {dict[language].fiscalOpinion.action}:{' '}
            {onFiscalOpinion && !downloadsBlocked
              ? dict[language].fiscalOpinion.hint
              : dict[language].fiscalOpinion.unavailable}
          </p>
        )}

        {[exportError, htmlError].map(
          (message) =>
            message && (
              <p
                key={message}
                role="alert"
                className="no-print mt-4 whitespace-pre-wrap break-words bg-notice px-4 py-3 text-sm text-n-1000"
              >
                {message}
              </p>
            ),
        )}

        <DegradedExportNotice report={report} language={language} />

        <div className="no-print mt-4 max-w-3xl space-y-1 text-xs text-n-700">
          {notes.map(({ text, ...data }) => (
            <p key={text} {...data}>
              {text}
            </p>
          ))}
          <AuditReuseNotice
            auditReport={auditReport}
            qualityReport={qualityReport}
            language={language}
            onRegenerate={onRegenerateAudits}
          />
        </div>

        {hasDiff && showDiff && (
          <div id="report-diff-panel" className="no-print mt-6">
            <ReportDiff
              before={originalContent ?? ''}
              after={content}
              affectedAccounts={affectedAccounts}
              language={language}
            />
          </div>
        )}

        <div className="mt-10 gap-12 border-t border-n-900 pt-8 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)]">
          {sections.length > 0 ? (
            <nav
              aria-label={es ? 'Índice del informe' : 'Report contents'}
              className="report-toc styled-scrollbar mb-8 lg:sticky lg:top-6 lg:mb-0 lg:max-h-[calc(100vh-8rem)] lg:self-start lg:overflow-y-auto"
            >
              <h2 className="text-sm font-medium text-n-1000">{es ? 'Índice' : 'Contents'}</h2>
              <ul className="mt-2 text-sm">
                {sections.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => scrollToSection(s.id)}
                      aria-current={activeSection === s.id ? 'location' : undefined}
                      className={cn(
                        'w-full rounded-xs px-2 py-1.5 text-left leading-snug transition-colors duration-150 max-lg:min-h-10',
                        'focus-visible:-outline-offset-2!',
                        activeSection === s.id
                          ? 'bg-selected text-n-1000'
                          : 'text-n-700 hover:bg-n-50 hover:text-n-1000',
                      )}
                    >
                      {s.title.replace(/[*_`]/g, '')}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          ) : (
            <span />
          )}
          <div className="report-prose-root min-w-0">
            <div className="-mx-1 mb-4">
              <AvisoIA idioma={language} />
            </div>
            {sections.length > 0 ? (
              sections.map((s) => (
                <div key={s.id} id={`report-section-${s.id}`} className="scroll-mt-6 pb-4">
                  <ReportMarkdown>{s.content}</ReportMarkdown>
                </div>
              ))
            ) : (
              <ReportMarkdown>{content}</ReportMarkdown>
            )}

            {/* Preguntas sobre el informe: sólo con el informe, su balance y la empresa. */}
            {report && rawData !== undefined && company && (
              <div className="report-followup mt-12">
                <ReportFollowUpChat
                  report={report}
                  rawData={rawData}
                  company={company}
                  language={language}
                  conversationId={conversationId}
                  initialTurns={initialTurns}
                  onTurnsChange={onTurnsChange}
                  onPatchReport={onPatchReport}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Aviso no bloqueante de pases degradados (pipeline-flujo-15): el informe se
 * puede descargar, pero Estrategia o Gobierno se completaron con esfuerzo de
 * razonamiento reducido y conviene revisarlos antes de emitir.
 */
export function DegradedExportNotice({
  report,
  language,
}: {
  report: unknown;
  language: 'es' | 'en';
}) {
  const notice = reportExportDegradedNotice(report, language);
  if (!notice) return null;
  return (
    <p
      role="status"
      data-testid="degraded-export-notice"
      className="no-print mt-4 whitespace-pre-wrap break-words bg-notice px-4 py-3 text-sm text-n-1000"
    >
      {notice}
    </p>
  );
}

export function PipelineWorkspace() {
  const {
    pipelineState,
    setPipelineState,
    pipelineInput,
    setPipelineInput,
    pendingRun,
    resumePendingRun,
    clearPendingRun,
    lastCompletedReport,
    setLastCompletedReport,
    updateReportTurns,
    setPendingChatContext,
    startConsultationFromIntake,
    setActiveMode,
    openIntakeForType,
    intakeDrafts,
    setIntakeDraft,
  } = useWorkspace();
  const [streamedContent, setStreamedContent] = useState('');
  const [report, setReport] = useState<FinancialReport | null>(null);
  // Backend report + data cruda + info empresa: necesario para Excel export
  // y para el chat de seguimiento. Se hidrata desde `lastCompletedReport`
  // al montar para preservar el viewer tras refresh.
  const [backendReport, setBackendReport] = useState<BackendFinancialReport | null>(
    lastCompletedReport?.report ?? null,
  );
  const [rawData, setRawData] = useState<string>(lastCompletedReport?.rawData ?? '');
  const [companyInfo, setCompanyInfo] = useState<CompanyInfo | null>(
    lastCompletedReport?.company ?? null,
  );
  const [conversationId, setConversationId] = useState<string>(
    lastCompletedReport?.conversationId ?? '',
  );
  const [initialTurns, setInitialTurns] = useState<ReportIterationTurn[]>(
    lastCompletedReport?.turns ?? [],
  );
  // Fase 2/3 — reportes completos del audit y meta-auditor. Se llenan tras
  // las fases 2 y 3 si el usuario los activó. Antes solo guardábamos resumen
  // (findingCounts, grade, score), perdiendo el detalle que el PDF editorial
  // necesita para AuditFindingsPage + QualityMetaAuditPage.
  // Se hidratan del reporte persistido: antes vivían solo en memoria y tras un
  // refresh el PDF exportado omitía sus páginas sin avisar.
  const [auditReport, setAuditReport] = useState<BackendAuditReport | null>(
    lastCompletedReport?.auditReport ?? null,
  );
  const [qualityReport, setQualityReport] = useState<BackendQualityAssessment | null>(
    lastCompletedReport?.qualityReport ?? null,
  );
  // Espejo en ref para leer el valor vigente desde la corrida asíncrona sin
  // recrear el closure (evita re-disparar el efecto de arranque).
  const auditReportRef = useRef<BackendAuditReport | null>(auditReport);
  // ─── Wave 4.F8 — HTML Editor Jefe (cap-stone visual) ─────────────────────
  // Estado del 4° entregable opcional. Se llena cuando el usuario clic
  // "Generar HTML" post-Phase 3. NO se persiste en localStorage para mantener
  // el blast radius pequeño — el HTML es regenerable desde el reporte vivo.
  // `htmlChecklistFailures` se popula con el linter §11 del agente y se muestra
  // como banner dentro de `<HtmlReportViewer>` si el agente detectó issues.
  const [htmlReport, setHtmlReport] = useState<string | null>(null);
  // `false` cuando el gate del Editor Jefe encontró un fallo bloqueante: el
  // HTML se entrega estampado como BORRADOR y el visor no debe ofrecerlo como
  // informe firmable. Auditoría 2026-08.
  const [htmlEmittable, setHtmlEmittable] = useState(true);
  const [htmlChecklistFailures, setHtmlChecklistFailures] = useState<
    Array<{ rule: string; detail: string; severity: 'block' | 'warn' }>
  >([]);
  const [isGeneratingHtml, setIsGeneratingHtml] = useState(false);
  const [htmlError, setHtmlError] = useState<string | null>(null);
  const [showHtmlViewer, setShowHtmlViewer] = useState(false);
  // Cache local de `niifContext.preprocessed` capturado durante Phase 1 — necesario
  // para que `clientSummarizeCoverage` corra al solicitar el HTML. Se llena en el
  // checkpoint NIIF.
  // Viaja con el ledger con que /niif lo produjo (I3-3, `pairCachedSource`):
  // /export y /html re-derivan ese preprocesado con él (niif-preproceso-33).
  const [cachedSource, setCachedSource] = useState<CachedPreprocessedSource>(EMPTY_CACHED_SOURCE);
  const cachedPreprocessed = cachedSource.preprocessed;
  // Capa 5 — FiscalSnapshot capturado durante Phase 1 SSE (evento fiscal_snapshot
  // o campo fiscalSnapshot en niif_phase). Se asigna a report.fiscalSnapshot en
  // los 3 checkpoints setLastCompletedReport y se envía a El Escudo vía POST.
  const fiscalSnapshotRef = useRef<FiscalSnapshot | null>(null);
  // Bloque Âncora NIIF (A01..A19/X01..X04/F01..F10) capturado durante Phase 1 SSE
  // (evento `niif_ancora` o campo `ancora` en niif_phase). Se asigna a
  // report.ancora en los checkpoints setLastCompletedReport y se envía a El
  // Escudo vía POST. Consumido por las 4 áreas vía `useAncoraView`.
  const ancoraRef = useRef<NiifAncora | null>(null);
  // Etapa que falló y por qué: decide si se ofrece reintentar o corregir datos.
  const [failure, setFailureState] = useState<PhaseFailure | null>(() =>
    pipelineInput && runtimeRun.niifFailure?.input === pipelineInput
      ? runtimeRun.niifFailure.failure
      : null,
  );
  // ─── Advertencias de validación contable ──────────────────────────────────
  // Auditoría 2026-08: el backend emitía por `event: warning` los errores del
  // validador de identidades (ecuación patrimonial, EFE contra PUC 11, ECP
  // contra patrimonio, totales contra el preprocesador) y aquí no había ni
  // handler ni estado, así que se descartaban en silencio. El reporte salía
  // con apariencia impecable y el descuadre no se le comunicaba a nadie.
  const [validationWarnings, setValidationWarnings] = useState<string[]>([]);
  const collectWarnings = useCallback((incoming: string[]) => {
    // `mergeWarnings` vive en `pipeline-resilience.ts` para poder testear la
    // deduplicación sin montar el componente.
    setValidationWarnings((prev) => mergeWarnings(prev, incoming));
  }, []);
  const [showRepair, setShowRepair] = useState(false);
  // ─── Phase 3 (hook 3): diff visual antes/despues ──────────────────────────
  // Cuando el usuario regenera con adjustments via el Doctor, capturamos el
  // markdown del reporte ANTES del regen aqui. El ReportViewer expone un
  // toggle "Ver cambios" si este state esta poblado y difiere del actual.
  // Reseteado en handleReset.
  const [originalReport, setOriginalReport] = useState<string | null>(null);
  // Cuentas afectadas por los adjustments aplicados — pasadas al diff para
  // resaltar las lineas del reporte que las mencionan.
  const [diffAffectedAccounts, setDiffAffectedAccounts] = useState<string[]>([]);
  // Stable id for the repair chat session — regenerated each time a new error
  // surfaces so server-side telemetry can group attempts by error occurrence.
  const [repairConvId, setRepairConvId] = useState<string>(() =>
    failure ? newRepairConvId() : '',
  );
  const { language } = useLanguage();
  /**
   * Idioma vigente leído por la corrida asíncrona.
   *
   * POR QUÉ un ref y no la variable del render: `language` estaba en las
   * dependencias del efecto que orquestaba el pipeline. Cambiar el idioma a
   * mitad de una corrida disparaba el cleanup (`controller.abort()`), el
   * re-run del efecto se cortaba por el guard de "mismo input" y el AbortError
   * se tragaba sin `setFailure` — el usuario se quedaba mirando el spinner para
   * siempre. Cada corrida fija el idioma con el que arrancó.
   */
  const languageRef = useRef(language);
  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  /**
   * Partes del reporte vigente que son stubs vacíos. Se calcula al rehidratar
   * desde localStorage y tras cada corrida; alimenta el banner de "reporte
   * incompleto" y el CTA de reanudación por sub-fase.
   */
  const [missingPhases, setMissingPhases] = useState<PipelinePhaseId[]>([]);

  /**
   * Checkpoint de la sub-fase NIIF (la cara). Permite reintentar SOLO
   * Estrategia/Gobierno sin volver a pagar el Analista NIIF y sin arriesgar
   * que el LLM devuelva cifras distintas a las que el usuario ya vio.
   */
  interface NiifRunCheckpoint {
    niifResult: NiifAnalysisResult;
    bindingTotals: string;
    preprocessed: unknown;
    company: CompanyInfo;
    rawData: string;
    conversationId: string;
    strategyResult: StrategicAnalysisResult | null;
    /**
     * Ledger con el que /niif ajustó `preprocessed`. Una reanudación lo
     * reenvía a /strategy, /governance y /consolidate, que re-derivan ese
     * preprocesado desde sus filas con él (cross-dep P1): sin él, un informe
     * honesto con ajustes recibiría 422 al reanudar tras una recarga.
     */
    adjustmentLedger: AdjustmentLedger | null;
    /**
     * Provisional, instrucciones y hechos excluidos de la corrida (I5-6): la
     * reanudación usa éstos, no los del intake vigente. `null` en un
     * checkpoint rehidratado sin registro de opciones (anterior a I5-6).
     */
    run: CheckpointRunOptions | null;
  }
  const checkpointRef = useRef<NiifRunCheckpoint | null>(null);
  // Espejo en estado del ref anterior: la UI necesita saber si hay checkpoint
  // reanudable, y leer un ref durante el render no dispara re-render.
  const [hasCheckpoint, setHasCheckpoint] = useState(false);

  // Repair chat lifecycle: tied to the presence of an error in the UI. Se
  // actualiza junto con el error (no en un efecto posterior).
  // - new error  -> mint conv id
  // - error gone -> clear conv id and collapse chat
  const setFailure = useCallback((next: PhaseFailure | null) => {
    setFailureState(next);
    if (next) {
      const freshId = newRepairConvId();
      setRepairConvId((prev) => prev || freshId);
    } else {
      setRepairConvId('');
      setShowRepair(false);
    }
  }, []);

  // Al montar rehidratamos el reporte persistido.
  //
  // Auditoría 2026-08 (`checkpoint-parcial-se-muestra-completo`): antes esto
  // hacía `mode: 'complete'` incondicional. Un checkpoint escrito tras el NIIF
  // (con Estrategia y Gobierno como stubs vacíos) se rehidrataba como reporte
  // TERMINADO: el cliente veía "PARTE II: ANALISIS ESTRATEGICO" seguida de
  // nada, con el botón de exportar a PDF habilitado y sin una sola advertencia.
  // Es el peor de los casos posibles — creer que se tiene un informe.
  const restoreLastReport = () => {
    if (lastCompletedReport) {
      const consolidated = lastCompletedReport.report.consolidatedReport;
      const missing = detectMissingPhases(lastCompletedReport.report);
      setReport({
        content: consolidated,
        sections: splitReportIntoSections(consolidated),
      });
      setMissingPhases(missing);
      setPipelineState((prev) => ({
        ...prev,
        mode: 'complete',
        completedStages: [
          1,
          ...(missing.includes('strategy') ? [] : [2]),
          ...(missing.includes('governance') ? [] : [3]),
        ],
      }));
      // `preprocessed` no cabe en localStorage; si sobrevivió en
      // sessionStorage (recarga del mismo tab) lo recuperamos: /governance lo
      // necesita para verificar el acta (sin él la sella, pipeline-flujo-03) y
      // /export y /html para cruzar contra el mismo balance que usó /niif.
      const storedPreprocessed = recallPreprocessedForResume(lastCompletedReport.conversationId);
      const storedLedger = storedPreprocessed
        ? recallAdjustmentLedgerForResume(lastCompletedReport.conversationId)
        : null;
      if (storedPreprocessed) {
        setCachedSource(pairCachedSource(storedPreprocessed, storedLedger));
      }
      // Reconstruimos el checkpoint NIIF para poder reanudar la sub-fase
      // faltante. `bindingTotals` es obligatorio en /strategy y /governance y
      // es lo único que persistimos en localStorage aparte del reporte.
      // El que sigue en memoria es de la misma corrida y está más completo.
      const stored =
        checkpointRef.current?.conversationId === lastCompletedReport.conversationId
          ? null
          : loadNiifCheckpoint(lastCompletedReport.conversationId);
      if (missing.length > 0 && stored) {
        checkpointRef.current = {
          niifResult: lastCompletedReport.report.niifAnalysis,
          bindingTotals: stored.bindingTotals,
          preprocessed: storedPreprocessed ?? null,
          company: lastCompletedReport.company,
          rawData: lastCompletedReport.rawData,
          conversationId: lastCompletedReport.conversationId,
          strategyResult: missing.includes('strategy')
            ? null
            : lastCompletedReport.report.strategicAnalysis,
          // I3-3: el ledger de la corrida del checkpoint, aunque su
          // preprocesado no haya cabido en sessionStorage.
          adjustmentLedger: resolveResumeLedger(lastCompletedReport.conversationId),
          // I5-6: provisional, instrucciones y exclusiones de ESA corrida.
          run: loadCheckpointRunOptions(lastCompletedReport.conversationId),
        };
        setHasCheckpoint(true);
      }
    }
  };
  const hydratedPipelineRef = useRef(false);
  useEffect(() => {
    if (hydratedPipelineRef.current) return;
    hydratedPipelineRef.current = true;
    // Si la corrida sigue viva (el componente se desmontó al navegar y volvió),
    // no la pisamos: `pipelineState` vive en el contexto y sigue avanzando.
    if (runtimeRun.inFlight) return;
    // El informe guardado es de otra corrida: mostrarlo aquí ocultaría que la
    // última se detuvo.
    if (failure) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- rehidratación única al montar: lee sessionStorage y el registro de módulo `runtimeRun`, que no existen en el servidor, y actualiza el contexto; en el render rompería la hidratación.
    restoreLastReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Orquesta la corrida. `start` indica desde qué sub-fase arranca:
   *
   *  - `'niif'`: corrida completa (requiere intake).
   *  - `'strategy'` / `'governance'`: reanudación con el checkpoint NIIF ya
   *    pagado. Auditoría 2026-08 (`sin-reanudacion-por-fase`): un transient en
   *    la fase 2 o 3 obligaba a re-ejecutar TODO desde el Analista NIIF, lo que
   *    además puede devolver cifras distintas a las que el usuario ya vio.
   *
   * Vive fuera del `useEffect` para que el mismo camino de código sirva al
   * arranque y al reintento — dos rutas separadas divergirían.
   */
  const runPipeline = useCallback(
    async (start: ReportPhase = 'niif') => {
    const intake = pipelineInput ?? pendingRun?.input ?? null;
    const resumeCheckpoint = checkpointRef.current;
    if (start === 'niif' && !intake) return;
    if (start !== 'niif' && !resumeCheckpoint) return;
    // Idioma congelado al arrancar: cambiarlo a mitad de corrida ya no la mata,
    // y tampoco produce un reporte mitad español mitad inglés.
    const runLanguage = languageRef.current;

    // Una corrida nueva cancela la anterior (reintento manual, regeneración con
    // ajustes). El DESMONTAJE del componente ya no aborta nada.
    runtimeRun.controller?.abort();
    const controller = new AbortController();
    runtimeRun.controller = controller;
    runtimeRun.inFlight = true;

    const isRerun = start === 'niif' && runtimeRun.startedInput !== null;
    if (start === 'niif') runtimeRun.startedInput = pipelineInput;
    runtimeRun.niifFailure = null;
    setFailure(null);
    setMissingPhases([]);
    if (start === 'niif') {
      // Las salvedades eran del intento anterior, quizá de otro archivo; esta
      // corrida emite las suyas.
      setValidationWarnings([]);
      setReport(null);
      setStreamedContent('');
    }
    // ITEM 4 ORDEN DE CIERRE — Reparación Fase 3 reconnection.
    // En re-runs (regenerateWithAdjustments / markProvisional / reintento), las
    // Fases 2 y 3 vuelven a correr — pero las fases anteriores dejaban estado
    // residual: `auditFindings`, `qualityGrade`, `qualityScore`, `auditReport`,
    // `qualityReport` seguían apuntando a la corrida ANTERIOR. El usuario veía
    // el "Score 95/100" estancado hasta que la nueva corrida terminaba 3 min
    // después. Aquí limpiamos TODO el estado audit + quality al inicio del
    // re-run para que la UI refleje el progreso correctamente.
    // Un informe nuevo nunca hereda la auditoría de otro. Esto sólo ocurría en
    // un re-run, así que tras recargar la página el primer informe de la sesión
    // conservaba la auditoría restaurada de `lastCompletedReport`: si la nueva
    // corrida no pedía auditoría, el resultado viejo quedaba emparejado con el
    // informe nuevo y salía en su descarga. En una reanudación (`start !==
    // 'niif'`) el resultado sí pertenece a esta corrida y se conserva.
    if (start === 'niif') {
      setAuditReport(null);
      auditReportRef.current = null;
      setQualityReport(null);
    }
    if (isRerun) {
      setPipelineState((prev) => ({
        ...prev,
        mode: 'running',
        currentStage: 1,
        completedStages: [],
        startedAt: new Date(),
        auditorsStarted: [],
        auditorsComplete: [],
        auditFindings: {},
        qualityGrade: undefined,
        qualityScore: undefined,
        phase2Error: undefined,
        phase3Error: undefined,
      }));
    } else {
      // Arranque normal o reanudación: dejamos el monitor en marcha desde ya.
      // En la reanudación el NIIF ya está pagado, así que la fase 1 se muestra
      // completa y el indicador salta directo a la sub-fase que falta.
      setPipelineState((prev) => ({
        ...prev,
        mode: 'running',
        currentStage: start === 'governance' ? 3 : start === 'strategy' ? 2 : 1,
        completedStages:
          start === 'governance' ? [1, 2] : start === 'strategy' ? [1] : prev.completedStages,
        startedAt: prev.startedAt ?? new Date(),
        phase2Error: undefined,
        phase3Error: undefined,
      }));
    }

    try {
      // ─── Phase 1: Financial Report (CRÍTICA, ahora 3 sub-fases) ───────
      // Wave 3.F2: en lugar de UNA llamada monolítica a /api/financial-report
      // (que acumulaba 5-15 min y disparaba "network error" mid-stream en
      // producción), orquestamos 3 sub-fases secuenciales contra los endpoints
      // split por F1. Cada endpoint tiene su propio maxDuration=800s — los
      // timeouts ya no se suman.
      //
      // Checkpoint progresivo: tras NIIF persistimos un reporte parcial en
      // localStorage. Si /strategy o /governance fallan, el NIIF NO se pierde
      // y el usuario puede ver/exportar lo que tiene + reintentar la sub-fase
      // fallida. Diagnóstico por sub-fase: el mensaje de error indica
      // exactamente qué agente reventó (no genérico "Phase 1 falló").
      let phase1Report: BackendFinancialReport | null = null;
      let niifResult: NiifAnalysisResult | null = null;
      let strategyResult: StrategicAnalysisResult | null = null;
      let governanceResult: GovernanceResult | null = null;
      let niifContext: {
        bindingTotals: string;
        preprocessed: unknown;
        company: CompanyInfo;
      } | null = null;
      // Conv id estable para todo el ciclo: minted antes de la primera sub-fase
      // para que el checkpoint progresivo no rote ids entre updates. En una
      // reanudación se conserva el id del checkpoint para no duplicar el
      // registro persistido ni huerfanar el chat de seguimiento.
      const nextConvId =
        start === 'niif'
          ? `report-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
          : (resumeCheckpoint as NiifRunCheckpoint).conversationId;

      // The provisional flag may have been attached locally by the repair chat
      // (handleMarkProvisional) — it is not on the NiifReportIntake type yet
      // so we read it via a narrow lookup. The Backend agent extends the
      // /api/financial-report/niif request schema to accept it.
      // Phase 2: same pattern for `adjustmentLedger`, attached locally by
      // handleRegenerateWithAdjustments. Backend route accepts it as
      // optional and applies adjustments post-preprocessing.
      const intakeWithExtras = (intake ?? null) as NiifRunIntake | null;
      // I3-3: en una reanudación el ledger y el balance son SIEMPRE los del
      // checkpoint (los que produjeron su preprocesado), no los del intake
      // vigente, que puede venir de una regeneración que falló en /niif.
      const runSources = resolveRunSources(start, intakeWithExtras, resumeCheckpoint);
      const adjustmentLedger = runSources.adjustmentLedger;
      // I5-6: lo mismo para provisional, instrucciones y hechos excluidos.
      // Ola 2 — hechos del negocio excluidos en la confirmación del intake
      // (Task 8). Se propaga a las 4 rutas del pipeline SOLO cuando hay
      // exclusiones, para que cada ruta netee la misma lista que confirmó el
      // usuario. Las rutas (Tasks 3–6) side-parsean `excludedFactIds` del body.
      const runOptions = resolveRunOptions(start, intakeWithExtras, resumeCheckpoint);
      const provisional = runOptions.provisional;
      const excludedFactIds = runOptions.excludedFactIds;
      const instructions = runOptions.instructions ?? undefined;

      // Handler común de progress events para las 3 sub-fases — mantiene la
      // misma semántica que el legacy: stage_start/complete actualizan el
      // indicador del PipelineMonitor (1=NIIF, 2=Strategy, 3=Governance),
      // stage_progress alimenta la vista en vivo de streamedContent.
      const onSubPhaseProgress = (evt: FinancialProgressEvent) => {
        if (evt.type === 'stage_start' && evt.stage <= 3) {
          setPipelineState((prev) => ({
            ...prev,
            mode: 'running',
            currentStage: evt.stage as 1 | 2 | 3,
          }));
        } else if (evt.type === 'stage_complete' && evt.stage <= 3) {
          const stageNum = evt.stage;
          setPipelineState((prev) => ({
            ...prev,
            completedStages: prev.completedStages.includes(stageNum)
              ? prev.completedStages
              : [...prev.completedStages, stageNum],
          }));
        } else if (evt.type === 'stage_progress') {
          setStreamedContent((prev) => prev + (prev ? '\n\n' : '') + `**${evt.detail}**`);
        }
      };

      // ─── Sub-fase 1.1: Analista NIIF ───────────────────────────────────
      // Si esta falla, no hay reporte que mostrar — abortamos y mostramos
      // error fatal. Las sub-fases 1.2/1.3 son recuperables vía checkpoint;
      // 1.1 no.
      //
      // En una reanudación NO se re-ejecuta: es la fase más cara y volver a
      // correrla podría devolver cifras distintas a las que el usuario ya vio.
      if (start !== 'niif') {
        const cp = resumeCheckpoint as NiifRunCheckpoint;
        niifResult = cp.niifResult;
        niifContext = {
          bindingTotals: cp.bindingTotals,
          preprocessed: cp.preprocessed,
          company: cp.company,
        };
        strategyResult = cp.strategyResult;
      } else
      // Corrida completa: aquí sí se ejecuta el Analista NIIF. El `else` cuelga
      // de este `try/catch` — no hay más ramas.
      try {
        // ingesta-01 — el preprocesado del upload viaja sólo si `rawData` es
        // exactamente el texto que lo produjo (handoff en memoria). El
        // servidor re-deriva igualmente desde `rawData` y lo prefiere; este
        // objeto es el respaldo cuando `rawData` no produce filas.
        // T.P./C.C. (ITEM 5), provisional, ledger del Doctor (con el `period`
        // de cada ajuste) y exclusiones: `buildNiifRequestBody`.
        const niifBody = buildNiifRequestBody({
          intake: intakeWithExtras!,
          language: runLanguage,
          uploadPreprocessed: recallUploadedPreprocessed(intake!.rawData),
        });

        // Reiniciamos el snapshot de la fase anterior (si hay un retry).
        fiscalSnapshotRef.current = null;
        ancoraRef.current = null;

        const niifPayload = await runSSEPhase<{
          niif: NiifAnalysisResult;
          context: { bindingTotals: string; preprocessed: unknown; company: CompanyInfo };
          fiscalSnapshot?: FiscalSnapshot;
          ancora?: NiifAncora;
        }>(
          '/api/financial-report/niif',
          niifBody,
          'niif_phase',
          controller.signal,
          PHASE_LABELS.niif[runLanguage],
          {
            onProgress: onSubPhaseProgress,
            onWarning: collectWarnings,
            // Captura los eventos sidecar que el backend emite ANTES de niif_phase
            // (contrato §4.2). Camino rápido: llegan antes del payload principal.
            onExtra: {
              fiscal_snapshot: (raw) => {
                const { fiscalSnapshot } = raw as { fiscalSnapshot?: FiscalSnapshot };
                if (fiscalSnapshot) fiscalSnapshotRef.current = fiscalSnapshot;
              },
              niif_ancora: (raw) => {
                const { ancora } = raw as { ancora?: NiifAncora };
                if (ancora) ancoraRef.current = ancora;
              },
            },
          },
        );

        niifResult = niifPayload.niif;
        niifContext = niifPayload.context;
        // Fallback: si fiscal_snapshot llegó embebido en niif_phase (contrato §4.2 —
        // "añadir fiscalSnapshot al payload de niif_phase"), lo capturamos aquí.
        if (!fiscalSnapshotRef.current && niifPayload.fiscalSnapshot) {
          fiscalSnapshotRef.current = niifPayload.fiscalSnapshot;
        }
        // Fallback: Âncora embebido en niif_phase para callers legacy.
        if (!ancoraRef.current && niifPayload.ancora) {
          ancoraRef.current = niifPayload.ancora;
        }
        // Capturamos el `preprocessed` para que el handler "Generar HTML"
        // pueda calcular `summarizeCoverage` / `auxiliariesProcessed` /
        // `sectorCIIU` sin necesidad de re-disparar Phase 1.
        setCachedSource(pairCachedSource(niifContext.preprocessed, adjustmentLedger));
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        const niifFailure = classifyPhaseFailure(err, 'niif');
        runtimeRun.niifFailure = { input: intake, failure: niifFailure };
        setFailure(niifFailure);
        setPipelineState((prev) => ({ ...prev, mode: 'idle' }));
        return;
      }

      // ─── CHECKPOINT 1: persistir NIIF parcial ANTES de strategy/governance ─
      // A partir de aquí, aunque la red se caiga y el usuario recargue, el
      // reporte NIIF vive en localStorage. Los stubs vacíos para
      // strategicAnalysis/governance permiten que el contrato BackendFinancialReport
      // se mantenga sin opcional-explosion; `detectMissingPhases` los reconoce
      // al rehidratar y la UI muestra el reporte como INCOMPLETO en vez de
      // presentarlo como terminado.
      const runRawData = runSources.rawData;
      // Guardamos el checkpoint reanudable ANTES de tocar Estrategia: si
      // /strategy revienta, el usuario puede reintentar SOLO esa sub-fase sin
      // volver a pagar el Analista NIIF.
      checkpointRef.current = {
        niifResult,
        bindingTotals: niifContext.bindingTotals,
        preprocessed: niifContext.preprocessed,
        company: niifContext.company,
        rawData: runRawData,
        conversationId: nextConvId,
        strategyResult,
        adjustmentLedger: adjustmentLedger ?? null,
        run: runOptions,
      };
      setHasCheckpoint(true);
      if (start === 'niif') {
        saveNiifCheckpoint({
          conversationId: nextConvId,
          bindingTotals: niifContext.bindingTotals,
          savedAt: new Date().toISOString(),
        });
        // El ledger de ESTA corrida viaja con su checkpoint (I3-3).
        saveCheckpointLedger(nextConvId, adjustmentLedger, undefined, runOptions);
        // Best-effort: sessionStorage con tope de tamaño (pipeline-flujo-03).
        persistPreprocessedForResume(nextConvId, niifContext.preprocessed, undefined, adjustmentLedger);
      }

      // Informe guardado de esta corrida, con las partes que ya están listas.
      let partial = start === 'niif' ? null : lastCompletedRef.current;
      if (start === 'niif') {
        const partialConsolidated = buildClientConsolidatedReport(
          niifContext.company,
          niifResult.fullContent,
          '',
          '',
          runLanguage,
        );
        const partialReport: BackendFinancialReport = {
          company: niifContext.company,
          niifAnalysis: niifResult,
          strategicAnalysis: emptyStrategy(),
          governance: emptyGovernance(),
          consolidatedReport: partialConsolidated,
          generatedAt: new Date().toISOString(),
          ...(fiscalSnapshotRef.current ? { fiscalSnapshot: fiscalSnapshotRef.current } : {}),
          ...(ancoraRef.current ? { ancora: ancoraRef.current } : {}),
        };
        setBackendReport(partialReport);
        setRawData(runRawData);
        setCompanyInfo(niifContext.company);
        setConversationId(nextConvId);
        setInitialTurns([]);
        partial = {
          report: partialReport,
          rawData: runRawData,
          company: niifContext.company,
          conversationId: nextConvId,
          turns: [],
          auditReport: null,
          qualityReport: null,
        };
        setLastCompletedReport(partial);
      }
      // Capa 5 — contexto fiscal al asistente (best-effort — canal
      // pendingChatContext). La persistencia DB del snapshot se hace tras
      // /consolidate, por referencia a la versión persistida
      // (tributario-modulos-24).
      if (fiscalSnapshotRef.current) {
        setPendingChatContext(
          buildFiscalContextBlock(fiscalSnapshotRef.current, niifContext.company, runLanguage),
        );
      }

      // ─── Sub-fase 1.2: Director de Estrategia ──────────────────────────
      // Si esta falla, persiste el checkpoint NIIF y el pipeline continúa
      // hasta que el usuario decida reintentar. Marcamos `phase2Error` con
      // el mensaje específico de la sub-fase para que el banner lo muestre.
      if (start !== 'governance' || strategyResult === null) {
        try {
          const strategyBody = {
            niifResult,
            bindingTotals: niifContext.bindingTotals,
            preprocessed: niifContext.preprocessed,
            // El servidor re-deriva ese preprocesado (ya ajustado por /niif)
            // desde sus filas con el MISMO ledger (cross-dep P1).
            ...htmlLedgerField(adjustmentLedger),
            company: niifContext.company,
            language: runLanguage,
            instructions,
            ...(excludedFactIds.length ? { excludedFactIds } : {}),
          };

          const strategyPayload = await runSSEPhase<{ strategy: StrategicAnalysisResult }>(
            '/api/financial-report/strategy',
            strategyBody,
            'strategy_phase',
            controller.signal,
            PHASE_LABELS.strategy[runLanguage],
            { onProgress: onSubPhaseProgress, onWarning: collectWarnings },
          );

          strategyResult = strategyPayload.strategy;
          checkpointRef.current = { ...checkpointRef.current!, strategyResult };
          // También en el informe guardado: si falla Gobierno, los indicadores
          // ya pagados se pueden ver y sobreviven a una recarga.
          if (partial?.conversationId === nextConvId) {
            partial = {
              ...partial,
              report: {
                ...partial.report,
                strategicAnalysis: strategyResult,
                consolidatedReport: buildClientConsolidatedReport(
                  niifContext.company,
                  niifResult.fullContent,
                  strategyResult.fullContent,
                  '',
                  runLanguage,
                ),
              },
            };
            setBackendReport(partial.report);
            setLastCompletedReport(partial);
          }
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') return;
          // Sub-fase 1.2 falló — el NIIF parcial sigue persistido y el
          // checkpoint reanudable vive en `checkpointRef`. `missingPhases`
          // habilita el CTA "Reintentar Estrategia", que NO vuelve a pagar el
          // Analista NIIF.
          setFailure(classifyPhaseFailure(err, 'strategy'));
          setMissingPhases(['strategy', 'governance']);
          setPipelineState((prev) => ({ ...prev, mode: 'idle' }));
          return;
        }
      }

      // ─── Sub-fase 1.3: Gobierno Corporativo ────────────────────────────
      try {
        const governanceBody = {
          niifResult,
          strategyResult,
          bindingTotals: niifContext.bindingTotals,
          preprocessed: niifContext.preprocessed,
          ...htmlLedgerField(adjustmentLedger),
          company: niifContext.company,
          language: runLanguage,
          instructions,
          ...(excludedFactIds.length ? { excludedFactIds } : {}),
        };

        const governancePayload = await runSSEPhase<{ governance: GovernanceResult }>(
          '/api/financial-report/governance',
          governanceBody,
          'governance_phase',
          controller.signal,
          PHASE_LABELS.governance[runLanguage],
          { onProgress: onSubPhaseProgress, onWarning: collectWarnings },
        );

        governanceResult = governancePayload.governance;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setFailure(classifyPhaseFailure(err, 'governance'));
        // Estrategia ya está pagada: el reintento arranca en Gobierno.
        setMissingPhases(['governance']);
        setPipelineState((prev) => ({ ...prev, mode: 'idle' }));
        return;
      }

      // ─── Ensamblaje final: construir BackendFinancialReport completo ────
      // Las 3 sub-fases corrieron OK. Reemplazamos los stubs del checkpoint
      // parcial con los resultados reales y reconstruimos el consolidatedReport
      // canónico (concatenación de los 3 fullContent — mismo formato que el
      // orchestrator legacy en `buildConsolidatedReport`).
      // Las salvedades del acta y de la Parte II se pliegan sobre la
      // reconciliación del NIIF: es el canal que apaga los botones de descarga
      // (`downloadsBlocked` lee `niifAnalysis.reconciliation.clean`). Sin esto,
      // un acta con la reserva legal mal calculada o una Parte II con cifras sin
      // ancla seguirían siendo descargables en Excel, PDF y HTML pese a llevar
      // el sello impreso en el cuerpo.
      niifResult = foldReportQualifications(niifResult, strategyResult, governanceResult);

      const fullConsolidated = buildClientConsolidatedReport(
        niifContext.company,
        niifResult.fullContent,
        strategyResult.fullContent,
        governanceResult.fullContent,
        runLanguage,
      );
      // pipeline-flujo-16 — gates post-render en servidor sobre el mismo
      // consolidado (validateConsolidatedReport + auditReportEmittable sin
      // skip). `validation` y `emittability` viajan en el reporte: apagan los
      // botones de descarga y /export los ve vía financialExportBlockers.
      const serverConsolidation = await runServerConsolidation({
        rawData: runRawData,
        company: niifContext.company,
        language: runLanguage,
        niifResult,
        strategyResult,
        governanceResult,
        adjustmentLedger,
        provisional,
        signal: controller.signal,
      });
      if (!serverConsolidation) return;
      const consolidationNotices = [
        ...serverConsolidation.validation.errors,
        ...(serverConsolidation.emittability?.kind === 'no-emitible'
          ? serverConsolidation.emittability.blockers.map((b) => b.message)
          : []),
        ...serverConsolidation.validation.warnings,
      ];
      if (consolidationNotices.length > 0) collectWarnings(consolidationNotices);
      // Procedencia servidor (P1): si /consolidate ensambló (y persistió) el
      // informe, la UI conserva EXACTAMENTE esa versión y su referencia; las
      // salidas se piden por referencia. Sin ella se usa el ensamblado local.
      phase1Report = serverConsolidation.report
        ? serverConsolidation.provenance
          ? attachServerVersion(serverConsolidation.report, serverConsolidation.provenance)
          : serverConsolidation.report
        : {
            company: niifContext.company,
            niifAnalysis: niifResult,
            strategicAnalysis: strategyResult,
            governance: governanceResult,
            consolidatedReport: serverConsolidation.consolidatedReport ?? fullConsolidated,
            validation: serverConsolidation.validation,
            ...(serverConsolidation.emittability
              ? { emittability: serverConsolidation.emittability }
              : {}),
            generatedAt: new Date().toISOString(),
            ...(fiscalSnapshotRef.current ? { fiscalSnapshot: fiscalSnapshotRef.current } : {}),
            ...(ancoraRef.current ? { ancora: ancoraRef.current } : {}),
          };
      // Capa 5 — Persistencia DB del snapshot fiscal (best-effort, no bloquea
      // UI). tributario-modulos-24: el servidor guarda el snapshot de la
      // versión persistida (calculado desde el balance re-derivado), no el que
      // recibió el navegador; sin versión persistida no hay nada que guardar.
      const persistedRef = readReportRef(phase1Report);
      if (persistedRef && phase1Report.fiscalSnapshot) {
        void (async () => {
          try {
            await fetch('/api/escudo/fiscal-anchor', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ reportRef: persistedRef }),
            });
          } catch {
            // Silencioso: la capa DB es best-effort. El snapshot ya está en localStorage.
          }
        })();
      }

      // ─── CHECKPOINT 2: actualizar reporte completo en localStorage ──────
      setBackendReport(phase1Report);
      setRawData(runRawData);
      setCompanyInfo(phase1Report.company);
      setConversationId(nextConvId);
      setMissingPhases([]);
      setLastCompletedReport({
        report: phase1Report,
        rawData: runRawData,
        company: phase1Report.company,
        conversationId: nextConvId,
        turns: [],
        // Se re-escriben abajo con el resultado real de las fases 2/3; aquí
        // preservamos lo que ya teníamos para no borrar una auditoría previa
        // durante una reanudación.
        auditReport: auditReportRef.current,
        qualityReport: null,
      });

      setPipelineState((prev) => ({
        ...prev,
        completedStages: [1, 2, 3],
        currentStage: 3,
        phase2Error: undefined,
        phase3Error: undefined,
      }));

      // ─── Phase 2: Auditoría Parte IV (tras Partes I-III) ───────────────
      // auditoria-calidad-07: los 4 dictámenes corren sobre el informe
      // completo (con el acta y el análisis de Estrategia) y con el
      // preprocesado de /niif. La spec v2.1 Parte IV los ubica después de
      // las Partes I, II y III; el paralelismo previo (sólo NIIF) ahorraba
      // ~45 s a costa de dictámenes sin el material que evalúan.
      // En una reanudación sólo re-corremos la auditoría si el intake la pedía
      // y no tenemos ya un resultado: repetirla gratis quemaría LLM de más.
      // Fallos NO destruyen el reporte: se registran como `phase2Error`.
      const auditEnabled =
        (intake?.outputOptions.auditPipeline ?? false) &&
        (start === 'niif' || auditReportRef.current === null);
      let phase2Report: BackendAuditReport | null = null;
      if (auditEnabled) {
        setPipelineState((prev) => ({ ...prev, mode: 'auditing' }));
        const outcome = await runAuditInBackground({
          report: phase1Report,
          preprocessed: niifContext.preprocessed,
          adjustmentLedger,
          language: runLanguage,
          signal: controller.signal,
          callbacks: {
            onAuditorStarted: (domain) => {
              setPipelineState((prev) => ({
                ...prev,
                auditorsStarted: prev.auditorsStarted.includes(domain)
                  ? prev.auditorsStarted
                  : [...prev.auditorsStarted, domain],
              }));
            },
            onAuditorComplete: (domain) => {
              setPipelineState((prev) => ({
                ...prev,
                auditorsComplete: prev.auditorsComplete.includes(domain)
                  ? prev.auditorsComplete
                  : [...prev.auditorsComplete, domain],
              }));
            },
            onAllAuditorsComplete: () => {
              setPipelineState((prev) => ({
                ...prev,
                auditorsComplete: ['niif', 'tributario', 'legal', 'revisoria'],
              }));
            },
            onFindings: (counts) => {
              setPipelineState((prev) => ({ ...prev, auditFindings: counts }));
            },
          },
        });
        // Abortada por un reintento / "Nuevo Reporte": la corrida vieja no
        // debe seguir escribiendo estado.
        if (controller.signal.aborted) return;
        if (outcome.ok) {
          phase2Report = outcome.value;
          if (phase2Report) {
            // Conservar el reporte completo para que el botón Exportar PDF
            // pueda incluir AuditFindingsPage con los 4 auditores + hallazgos.
            setAuditReport(phase2Report);
            auditReportRef.current = phase2Report;
          }
        } else {
          setPipelineState((prev) => ({ ...prev, phase2Error: outcome.error }));
        }
      }

      // ─── Phase 3: Quality Meta-Audit (OPCIONAL, no-bloqueante, retry) ──
      // Esta es la fase mas fragil: NO hay streaming, todo llega en un unico
      // `await .json()` que puede tardar 60-180s. Es la que disparo el bug
      // original `net::ERR_NETWORK_CHANGED`. Mitigacion: retry con backoff
      // ante errores de red + aislamiento del catch.
      let phase3Report: BackendQualityAssessment | null = null;
      if (intake?.outputOptions.metaAudit) {
        setPipelineState((prev) => ({ ...prev, mode: 'quality' }));
        try {
          // Tipamos como QualityAssessment completo — antes solo extraíamos
          // {grade, score}, descartando dimensiones / IFRS18 / ISO 25012 /
          // ISO 42001. Ese detalle es necesario para QualityMetaAuditPage.
          const quality = await fetchJSONWithRetry<BackendQualityAssessment>(
            '/api/financial-quality',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              // auditoria-calidad-11: con el preprocesado la meta-auditoría
              // verifica periodos y ecuación en lugar de declararlos no
              // verificados.
              body: JSON.stringify(
                buildQualityRequestBody({
                  report: phase1Report,
                  auditReport: phase2Report,
                  language: runLanguage,
                  preprocessed: niifContext.preprocessed,
                  adjustmentLedger,
                }),
              ),
              signal: controller.signal,
            },
            { retries: 2, backoffMs: [1000, 3000] },
          );
          setPipelineState((prev) => ({
            ...prev,
            qualityGrade: quality.grade as QualityGrade,
            qualityScore: quality.overallScore,
          }));
          setQualityReport(quality);
          phase3Report = quality;
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') return;
          const msg = err instanceof Error ? err.message : 'Error desconocido';
          setPipelineState((prev) => ({ ...prev, phase3Error: msg }));
        }
      }

      // ─── CHECKPOINT 3: reporte completo + auditorías persistidas ────────
      // Auditoría 2026-08 (`audit-quality-no-persisten`): `auditReport` y
      // `qualityReport` solo vivían en memoria, así que tras un refresh el PDF
      // salía sin las páginas de auditoría y meta-auditoría, sin avisar.
      setLastCompletedReport({
        report: phase1Report,
        rawData: runRawData,
        company: phase1Report.company,
        conversationId: nextConvId,
        turns: [],
        auditReport: phase2Report ?? auditReportRef.current,
        qualityReport: phase3Report,
      });
      // La corrida terminó: ya no hay nada que reanudar.
      clearPendingRun();
      clearNiifCheckpoint();
      clearCheckpointLedger();

      // ─── Finalize ────────────────────────────────────────────────────
      // Independientemente de si Fase 2/3 fallaron, el reporte NIIF se
      // muestra. Los warnings se surfacean via `phase2Error` / `phase3Error`.
      const consolidated = phase1Report.consolidatedReport;
      setReport({
        content: consolidated,
        sections: splitReportIntoSections(consolidated),
      });

      setPipelineState((prev) => ({
        ...prev,
        mode: 'complete',
        completedAt: new Date(),
      }));
    } finally {
      // Solo la corrida vigente puede liberar el registro: una corrida vieja
      // que termina tarde (abortada por un reintento) no debe marcar como
      // "libre" al pipeline que acaba de arrancar.
      if (runtimeRun.controller === controller) {
        runtimeRun.inFlight = false;
        runtimeRun.controller = null;
      }
    }
    },
    // OJO: `language` NO va aquí (se congela por corrida vía `languageRef`).
    // Ponerlo re-creaba el callback y el efecto de arranque, y el cleanup
    // abortaba la corrida en curso al cambiar de idioma.
    [
      pipelineInput,
      pendingRun,
      collectWarnings,
      setFailure,
      clearPendingRun,
      setPipelineState,
      setLastCompletedReport,
      setPendingChatContext,
    ],
  );

  // Arranque: un intake nuevo (identidad distinta) dispara la corrida.
  // El guard vive en el registro de MÓDULO, no en un ref del componente: si el
  // usuario navega y vuelve, el remount no debe cobrar el reporte dos veces.
  useEffect(() => {
    if (!pipelineInput) return;
    if (runtimeRun.dispatchedInput === pipelineInput) return;
    runtimeRun.dispatchedInput = pipelineInput;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- arranca un trabajo externo (corrida SSE de 3-5 min) con el guard de módulo de arriba; el estado que toca describe esa corrida.
    void runPipeline('niif');
    // Sin cleanup que aborte: desmontar el componente ya no cancela una corrida
    // de 3-5 minutos ya pagada. Los checkpoints se escriben en el contexto
    // (que no se desmonta) y el usuario reencuentra el reporte al volver.
  }, [pipelineInput, runPipeline]);

  // Aviso del navegador si el usuario refresca o cierra el tab durante la
  // corrida. Es la única barrera posible a nivel de documento: una recarga sí
  // mata el fetch (a diferencia de navegar dentro de la SPA).
  useEffect(() => {
    const running =
      pipelineState.mode === 'running' ||
      pipelineState.mode === 'auditing' ||
      pipelineState.mode === 'quality';
    if (!running) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Los navegadores modernos ignoran el texto y muestran su propio copy.
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [pipelineState.mode]);

  const isRunning = pipelineState.mode !== 'idle' && pipelineState.mode !== 'complete';
  const isComplete = pipelineState.mode === 'complete';

  // ─── Handlers para acciones del ReportViewer ────────────────────────────
  // "Nuevo Reporte": limpia el reporte en memoria y reabre el form.
  const handleReset = useCallback(() => {
    // "Nuevo Reporte" es la ÚNICA acción del usuario que cancela explícitamente
    // una corrida viva. El desmontaje ya no lo hace.
    runtimeRun.controller?.abort();
    runtimeRun.controller = null;
    runtimeRun.inFlight = false;
    runtimeRun.dispatchedInput = null;
    runtimeRun.niifFailure = null;
    checkpointRef.current = null;
    setHasCheckpoint(false);
    clearNiifCheckpoint();
    clearCheckpointLedger();
    setMissingPhases([]);
    setAuditReport(null);
    auditReportRef.current = null;
    setQualityReport(null);
    setValidationWarnings([]);
    setReport(null);
    setBackendReport(null);
    setRawData('');
    setCompanyInfo(null);
    setConversationId('');
    setInitialTurns([]);
    setStreamedContent('');
    setFailure(null);
    setShowRepair(false);
    setRepairConvId('');
    setOriginalReport(null);
    setDiffAffectedAccounts([]);
    // Wave 4.F8 — limpieza del 4° entregable opcional.
    setHtmlReport(null);
    setHtmlEmittable(true);
    setHtmlChecklistFailures([]);
    setHtmlError(null);
    setShowHtmlViewer(false);
    setIsGeneratingHtml(false);
    setCachedSource(EMPTY_CACHED_SOURCE);
    clearPreprocessedForResume();
    runtimeRun.startedInput = null;
    setPipelineInput(null);
    setPipelineState((prev) => ({
      ...prev,
      mode: 'idle',
      currentStage: 0,
      completedStages: [],
      auditorsStarted: [],
      auditorsComplete: [],
      auditFindings: {},
      qualityGrade: undefined,
      qualityScore: undefined,
      startedAt: undefined,
      completedAt: undefined,
      phase2Error: undefined,
      phase3Error: undefined,
    }));
  }, [setFailure, setPipelineInput, setPipelineState]);

  /**
   * Reintento por sub-fase, incluida la primera. Reutiliza `runPipeline` (mismo
   * camino de código que el arranque) para no tener dos ensamblajes del reporte
   * que puedan divergir. `inFlight` cambia en el acto, antes de cualquier
   * render: el segundo clic de un doble clic no lanza otra corrida.
   */
  const handleResumePhase = useCallback(
    (phase: ReportPhase) => {
      if (runtimeRun.inFlight) return;
      if (phase !== 'niif' && !checkpointRef.current) return;
      void runPipeline(phase);
    },
    [runPipeline],
  );

  /**
   * Conserva en el formulario lo que la persona cargó (al enviarlo se vació).
   * Si ya lo reabrió y cambió algo, ese borrador es más nuevo y se respeta.
   */
  const keepRunAsDraft = () => {
    // Tras una recarga la corrida interrumpida sigue en `pendingRun`.
    const input = pipelineInput ?? pendingRun?.input;
    if (!input || intakeDrafts.niif_report) return;
    setIntakeDraft('niif_report', intakeDraftFromRun(input));
  };
  const handleChangeData = () => {
    keepRunAsDraft();
    openIntakeForType('niif_report');
  };
  const handleShowReport = () => {
    if (failure?.phase === 'niif') {
      keepRunAsDraft();
      // El informe guardado no es de esta corrida: sin soltar su intake, las
      // descargas usarían sus opciones y su periodo.
      setPipelineInput(null);
      runtimeRun.niifFailure = null;
    }
    setFailure(null);
    restoreLastReport();
  };

  /** ¿Se puede reanudar sin volver a pagar el Analista NIIF? */
  const canResumePhase = missingPhases.length > 0 && hasCheckpoint;

  // "Aplicar al reporte": muta consolidatedReport + re-splits sections + persiste.
  const handlePatchReport = useCallback(
    (newMd: string) => {
      setReport({
        content: newMd,
        sections: splitReportIntoSections(newMd),
      });
      setBackendReport((prev) => {
        if (!prev) return prev;
        // Editado en el navegador: ya no es la versión persistida. Se suelta la
        // referencia para que las descargas no digan "procedencia verificada"
        // de un contenido que el servidor no tiene (salen "no verificada") y se
        // marca como editado: el servidor produce el texto desde las cifras
        // estructuradas, así que la edición no llega a las descargas y éstas
        // lo declaran (procedencia-R2-07; aviso visible abajo).
        const next = applyReportPatch(prev, newMd);
        // Persistir el nuevo estado completo.
        if (companyInfo && conversationId) {
          setLastCompletedReport({
            report: next,
            rawData,
            company: companyInfo,
            conversationId,
            turns: initialTurns,
          });
        }
        return next;
      });
    },
    [companyInfo, conversationId, rawData, initialTurns, setLastCompletedReport],
  );

  // "Regenerar" en el aviso de resultado ya emitido (Partes IV/V). El reporte
  // guardado se lee al terminar: el chat pudo añadir turnos mientras tanto.
  const lastCompletedRef = useRef(lastCompletedReport);
  useEffect(() => {
    lastCompletedRef.current = lastCompletedReport;
  }, [lastCompletedReport]);
  const handleRegenerateAudits = useCallback(async (): Promise<string | null> => {
    if (!backendReport || !readReportRef(backendReport) || runtimeRun.inFlight) return null;
    // Registrado como corrida viva: "Nuevo Reporte" u otra corrida lo cancelan.
    const controller = new AbortController();
    runtimeRun.controller = controller;
    runtimeRun.inFlight = true;
    try {
      const next = await regenerateAudits({
        report: backendReport, auditReport, qualityReport, signal: controller.signal,
      });
      if (controller.signal.aborted) return null;
      setAuditReport(next.auditReport);
      auditReportRef.current = next.auditReport;
      setQualityReport(next.qualityReport);
      setPipelineState((prev) => ({
        ...prev,
        qualityGrade: next.qualityReport?.grade as QualityGrade | undefined,
        qualityScore: next.qualityReport?.overallScore,
      }));
      const stored = lastCompletedRef.current;
      if (stored && stored.conversationId === conversationId) {
        setLastCompletedReport({ ...stored, auditReport: next.auditReport, qualityReport: next.qualityReport });
      }
      return next.error;
    } finally {
      if (runtimeRun.controller === controller) {
        runtimeRun.controller = null;
        runtimeRun.inFlight = false;
      }
    }
  }, [backendReport, auditReport, qualityReport, conversationId, setLastCompletedReport, setPipelineState]);

  // El dictamen corre como los demás informes especializados: en su propia
  // conversación, con avance, reintento e historial.
  const fiscalOpinionPipeline = buildFiscalOpinionPipeline(backendReport, auditReport, language);
  const handleFiscalOpinion = fiscalOpinionPipeline && companyInfo
    ? () => {
        startConsultationFromIntake('fiscal-audit-opinion', {
          message: dict[language].fiscalOpinion.message
            .replace('{company}', companyInfo.name)
            .replace('{period}', companyInfo.fiscalPeriod),
          documents: [],
          pipeline: fiscalOpinionPipeline,
        });
        setActiveMode('chat');
      }
    : null;

  // Persistencia de turnos del chat de seguimiento.
  const handleTurnsChange = useCallback(
    (turns: ReportIterationTurn[]) => {
      if (!conversationId) return;
      updateReportTurns(conversationId, turns);
    },
    [conversationId, updateReportTurns],
  );

  // ─── Repair chat: mark provisional ───────────────────────────────────────
  // Triggered by RepairChat when the agent decides (via `mark_provisional`
  // tool) that the user wants to bypass the validator hard-fail. We reset
  // error state and re-trigger the pipeline by minting a NEW input object
  // (carries the override flag). The effect on `pipelineInput` re-fires
  // because `lastProcessedInputRef` no longer matches the new reference.
  const handleMarkProvisional = useCallback(
    (reason: string) => {
      setShowRepair(false);
      setFailure(null);
      if (!pipelineInput) return;
      const provisional: ProvisionalFlag = { active: true, reason };
      // The shared NiifReportIntake type does not yet declare `provisional` —
      // we attach it locally and the api/financial-report route reads it via
      // its own (Backend-agent-extended) request schema. Cast at the boundary
      // to avoid mutating the global type from this file.
      const next = { ...pipelineInput, provisional } as NiifReportIntake;
      setPipelineInput(next);
    },
    [pipelineInput, setFailure, setPipelineInput],
  );

  // ─── Repair chat: regenerate with applied adjustments (Phase 2) ──────────
  // Triggered by RepairChat when the user has confirmed at least one
  // adjustment via the inline propose/apply UI. The component already
  // filters to `status === 'applied'` before invoking this callback.
  //
  // Mutual exclusion with `provisional`: applying real adjustments supersedes
  // the provisional override — there is no need to mark a report as
  // provisional if the user has actually repaired the data. We therefore
  // CLEAR `provisional` when re-running with adjustments. (If the user later
  // wants to bypass validation again, the repair chat can re-emit it.)
  const handleRegenerateWithAdjustments = useCallback(
    (applied: Adjustment[]) => {
      if (!pipelineInput) return;
      setShowRepair(false);
      setFailure(null);
      // ─── Phase 3 hook 3: capturar reporte original ANTES del regen ─────
      // El reporte vivo puede venir de dos lugares dependiendo de si hubo
      // un patch del chat de seguimiento: prefer backend.consolidatedReport
      // (autoritativo, es lo que el backend ya emitio) y caer a report.content.
      // Si ninguno existe (caso raro: regenerando sin reporte previo), no
      // capturamos — el toggle de diff simplemente no aparecera.
      const previousMarkdown =
        backendReport?.consolidatedReport ?? report?.content ?? null;
      if (previousMarkdown && previousMarkdown.trim().length > 0) {
        setOriginalReport(previousMarkdown);
      }
      // Cuentas afectadas — codigos PUC unicos del set aplicado, para que
      // el diff las pueda resaltar.
      setDiffAffectedAccounts(
        Array.from(new Set(applied.map((a) => a.accountCode).filter(Boolean))),
      );
      // Mint a NEW reference so the pipeline effect re-fires (it compares
      // identity against `lastProcessedInputRef.current`).
      // Los ajustes pasan tal cual, con su `period` (cross-dep I1-4).
      setPipelineInput(buildRegenerationIntake(pipelineInput, applied));
    },
    [pipelineInput, setFailure, setPipelineInput, backendReport, report],
  );

  // ─── Wave 4.F8 — Generar reporte HTML 1+1 v8.1 (cap-stone visual) ───────
  // Post-Phase 3. Compone el payload exigido por `/api/financial-report/html`:
  //   - 3 JSONs estructurados (NIIF + Strategy + Governance).
  //   - Echo de `company`.
  //   - `metadata` pre-cocinada determinísticamente en cliente: hash SHA-256
  //     vía Web Crypto, cobertura por clase PUC, confianza global agregada,
  //     conteos de alertas/findings por severidad.
  //
  // Diseño no-bloqueante: si el endpoint falla, NO destruye el reporte
  // existente — sólo se muestra `htmlError` y el viewer Markdown queda
  // intacto. Permite reintentar haciendo click otra vez.
  //
  // Ledger del Doctor de Datos con el que se piden /export y /html: el que
  // produjo el preprocesado en caché (pipeline-flujo-07, niif-preproceso-33;
  // I3-3), nunca el de otra corrida en memoria o pendiente.
  const effectiveAdjustmentLedger = cachedSource.adjustmentLedger;
  const handleGenerateHtml = useCallback(async () => {
    if (!backendReport || !companyInfo || isGeneratingHtml) return;
    // Mismo gate que Excel y PDF: el HTML editorial de 15 páginas es el
    // entregable que más lee el cliente, y reproduce las mismas cifras que la
    // reconciliación no logró cuadrar. Un informe sellado CON SALVEDADES no se
    // emite en NINGÚN formato — el visor Markdown sigue disponible con el sello
    // en portada, que es donde el usuario debe leer las salvedades.
    // pipeline-flujo-14 / -16: el mismo gate cubre el informe INCOMPLETO y los
    // gates post-render del servidor (validation / emittability).
    const htmlBlock = resolveReportExportBlock(backendReport);
    if (htmlBlock) {
      setHtmlError(
        reportExportBlockCopy(htmlBlock, language, 'generate').title,
      );
      return;
    }

    // pipeline-flujo-19: antes el botón no hacía nada, sin mensaje, cuando la
    // sesión ya no tenía el preprocesado (recarga). Con versión persistida el
    // servidor lo toma de ella; sin ninguna de las dos fuentes, se explica.
    const htmlSource = resolveHtmlSource(backendReport, cachedPreprocessed);
    if (htmlSource.kind === 'missing') {
      setHtmlError(dict[language].reportProvenance.htmlMissingSource);
      return;
    }

    setHtmlError(null);
    setIsGeneratingHtml(true);

    try {
      // Extraer los 3 JSONs estructurados del reporte backend. Pre-Fase-2 los
      // agentes legacy no emitían `.json`; en producción 2026-05-13 todos
      // emiten — pero hacemos lookup defensivo.
      const niifJson = backendReport.niifAnalysis.json;
      const strategyJson = backendReport.strategicAnalysis.json;
      const governanceJson = backendReport.governance.json;

      if (!niifJson || !strategyJson || !governanceJson) {
        throw new Error(
          language === 'es'
            ? 'Este informe no trae los datos que necesita la versión HTML. Vuelva a generarlo para usar esta opción.'
            : 'This report lacks the data the HTML version needs. Generate it again to use this option.',
        );
      }

      // Pre-cocinado de metadata determinístico.
      const reportMode = readReportMode(niifJson);
      const coverage = clientSummarizeCoverage(cachedPreprocessed);
      const globalConfidence = clientAggregateConfidence({
        niif: niifJson,
        strategy: strategyJson,
        governance: governanceJson,
      });
      const hash = await clientComputeReportHash({
        niif: niifJson,
        strategy: strategyJson,
        governance: governanceJson,
      });
      const alertsCounts = countAlertsBySeverity(strategyJson, auditReport);
      const auxiliariesProcessed = readAuxiliariesProcessed(cachedPreprocessed);
      const sectorCIIU = readSectorCIIU(cachedPreprocessed);
      // pipeline-flujo-17 (d): año, inicio y cierre salen del periodo del
      // balance preprocesado (un corte a junio cierra el 30 de junio), no de
      // `AAAA-01-01 / AAAA-12-31` fijos. Respaldo: el periodo del JSON NIIF
      // (alineado al balance en /niif) y, por último, el del intake.
      const niifJsonPeriod = (niifJson as { company?: { fiscalPeriod?: unknown } }).company
        ?.fiscalPeriod;
      const {
        periodYear: fiscalPeriod,
        periodStart,
        periodEnd,
      } = derivePeriodBounds(
        cachedPreprocessed,
        (typeof niifJsonPeriod === 'string' ? niifJsonPeriod : '') ||
          backendReport.company.fiscalPeriod ||
          pipelineInput?.fiscalPeriod ||
          '',
      );
      const generatedAt = new Date().toISOString();
      // `extractedAt` ideal = momento de upload del balance. No lo tenemos en
      // el estado actual del workspace; usamos `generatedAt` como fallback.
      // El renderer Slide 12 los diferencia visualmente — sin breakage si
      // coinciden.
      const extractedAt = backendReport.generatedAt ?? generatedAt;

      // Datos de la empresa que la portada y el cierre imprimen literales. El
      // que no declaró la persona sale «N/D»: nunca un tipo societario, una ley
      // o un grupo NIIF supuestos en un documento que el cliente firma.
      const { entityCity, entityType, entityLaw, entityGroup } = htmlEntityFields(companyInfo);

      // Fecha de emisión human-readable en español: "13 de mayo de 2026"
      const issuedDate = new Date(generatedAt);
      const issuedAtHuman = issuedDate.toLocaleDateString(
        language === 'es' ? 'es-CO' : 'en-US',
        { year: 'numeric', month: 'long', day: 'numeric' },
      );

      const metadata = {
        reportMode,
        entityNit: backendReport.company.nit,
        entityName: backendReport.company.name,
        entityCity,
        entityType,
        entityLaw,
        entityGroup,
        periodStart,
        periodEnd,
        periodYear: fiscalPeriod,
        generatedAt,
        extractedAt,
        issuedAtHuman,
        // La ficha técnica del reporte declaraba `gpt-5.5` hardcodeado mientras
        // el pipeline corría otro modelo: un dato de trazabilidad FALSO impreso
        // junto al hash SHA-256 de integridad, en un documento que el cliente
        // firma. `CLIENT_REPORT_MODEL_ID` es el espejo del default de
        // `MODEL_IDS.FINANCIAL_PIPELINE` (hay test de deriva). El cierre
        // definitivo es que /api/financial-report/html lo sobrescriba
        // server-side con el id ya resuelto — fuera de esta frontera.
        modelId: CLIENT_REPORT_MODEL_ID,
        agentVersion: '1+1 v10.1' as const,
        globalConfidence,
        alertsCounts,
        auxiliariesProcessed,
        coverageByClass: coverage,
        sectorCIIU,
        reportHashSha256: hash,
      };

      // Ola 2 — misma lista de hechos excluidos que confirmó el intake
      // (Task 8). `pipelineInput` es opcional en este callback, de ahí el
      // acceso defensivo. Solo se envía cuando hay exclusiones.
      const excludedFactIds = pipelineInput?.excludedFactIds ?? [];
      const body = {
        niifReport: niifJson,
        strategyReport: strategyJson,
        governanceReport: governanceJson,
        company: backendReport.company,
        metadata,
        language,
        // pipeline-flujo-10: /html cruza el JSON NIIF contra las anclas del
        // mismo balance que usó /niif antes de pagar el Editor Jefe.
        preprocessed: cachedPreprocessed ?? null,
        // niif-preproceso-33: /html re-deriva ese preprocesado desde sus filas
        // con los mismos ajustes confirmados del Doctor de Datos.
        ...htmlLedgerField(effectiveAdjustmentLedger),
        // Veredictos del informe (sólo endurecen): acta y Parte II
        // (e2e-niif-16), reconciliación NIIF y gates de /consolidate
        // (procedencia-R2-03).
        ...htmlReportVerdicts(backendReport),
        // pipeline-flujo-21: un consolidado BORRADOR (override del Doctor de
        // Datos) hace que el sello de procedencia del HTML lo aclare.
        ...(isProvisionalDraft(backendReport) ? { provisional: { active: true } } : {}),
        ...(excludedFactIds.length ? { excludedFactIds } : {}),
        // Procedencia servidor (P1): con referencia, el servidor toma los JSON,
        // el preprocesado, los veredictos y las cifras de la metadata de la
        // versión persistida; lo anterior queda sólo como presentación.
        ...(htmlSource.kind === 'ref' ? { reportRef: htmlSource.ref } : {}),
      };

      const controller = new AbortController();
      const result = await runSSEPhase<{
        html: string;
        metadata: typeof metadata;
        checklistFailures: Array<{ rule: string; detail: string; severity: 'block' | 'warn' }>;
        /**
         * `false` cuando algún check BLOQUEANTE del linter §11 o de la
         * reconciliación HTML↔JSON no pasó — típicamente una cifra vinculante
         * que no aparece literal en el HTML, o un desliz de escala ×100. El
         * HTML ya viene estampado como BORRADOR, pero el visor necesita el
         * flag para no ofrecer la descarga como si fuera un informe firmable.
         */
        emittable?: boolean;
      }>(
        '/api/financial-report/html',
        body,
        'html_phase',
        controller.signal,
        language === 'es' ? 'Editor Jefe HTML' : 'HTML Editor',
      );

      setHtmlReport(result.html);
      setHtmlChecklistFailures(result.checklistFailures ?? []);
      // `!== false` y no `!result.emittable`: un payload legacy sin el campo se
      // trata como emitible, para no romper reportes ya persistidos.
      setHtmlEmittable(result.emittable !== false);
      setShowHtmlViewer(true);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : 'Error desconocido';
      setHtmlError(
        language === 'es'
          ? `No se pudo generar el HTML: ${msg}`
          : `Could not generate HTML: ${msg}`,
      );
    } finally {
      setIsGeneratingHtml(false);
    }
  }, [
    backendReport,
    companyInfo,
    cachedPreprocessed,
    isGeneratingHtml,
    auditReport,
    language,
    pipelineInput,
    effectiveAdjustmentLedger,
  ]);

  const handleToggleRepair = () => setShowRepair((open) => !open);

  // Tras un refresh `pipelineInput` es null; caemos al intake persistido para
  // no exportar un PDF con páginas que el usuario había destildado.
  const effectiveOutputOptions =
    pipelineInput?.outputOptions ?? pendingRun?.input.outputOptions ?? null;

  if (isComplete && report) {
    // Wave 4.F8 — el HtmlReportViewer toma el área completa cuando el usuario
    // genera la versión HTML y el servidor respondió OK. «Volver al informe» regresa
    // al ReportViewer Markdown. NO desmontamos `<ReportViewer>` (queda en
    // memoria para preservar scroll position + turns del chat de seguimiento)
    // — sólo lo ocultamos vía conditional rendering.
    if (showHtmlViewer && htmlReport) {
      return (
        <div className="h-full flex flex-col">
          <HtmlReportViewer
            html={htmlReport}
            nit={backendReport?.company.nit ?? companyInfo?.nit ?? ''}
            fiscalPeriod={
              backendReport?.company.fiscalPeriod ?? pipelineInput?.fiscalPeriod ?? ''
            }
            checklistFailures={htmlChecklistFailures}
            emittable={htmlEmittable}
            language={language}
            onClose={() => setShowHtmlViewer(false)}
          />
        </div>
      );
    }
    return (
          <ReportViewer
            content={report.content}
            sections={report.sections}
            report={backendReport ?? undefined}
            rawData={rawData || undefined}
            company={companyInfo ?? undefined}
            language={language}
            conversationId={conversationId || undefined}
            initialTurns={initialTurns}
            auditReport={auditReport}
            qualityReport={qualityReport}
            outputOptions={effectiveOutputOptions}
            preprocessed={cachedPreprocessed}
            adjustmentLedger={effectiveAdjustmentLedger}
            onReset={handleReset}
            onPatchReport={handlePatchReport}
            onRegenerateAudits={handleRegenerateAudits}
            onTurnsChange={handleTurnsChange}
            originalContent={originalReport}
            affectedAccounts={diffAffectedAccounts}
            onGenerateHtml={handleGenerateHtml}
            isGeneratingHtml={isGeneratingHtml}
            htmlReady={htmlReport !== null}
            onShowHtml={() => setShowHtmlViewer(true)}
            htmlError={htmlError}
            onFiscalOpinion={handleFiscalOpinion}
            // Un informe sin sus tres partes, o con la ecuación rota, "sale
            // bien" en apariencia: por eso las comprobaciones van arriba.
            checks={
              <ReportChecks
                report={backendReport}
                auditReport={auditReport}
                qualityReport={qualityReport}
                language={language}
                missingPhases={missingPhases}
                onResume={canResumePhase ? handleResumePhase : null}
                auditError={pipelineState.phase2Error}
                qualityError={pipelineState.phase3Error}
                warnings={validationWarnings}
              />
            }
          />
    );
  }

  // Phase 2 visual indicator: when the pipeline is running with applied
  // adjustments, show a thin banner so the user knows the regeneration was
  // not a fresh run. Read via the same narrow lookup used in the fetch.
  const adjustmentLedger = (pipelineInput as
    | (NiifReportIntake & { adjustmentLedger?: AdjustmentLedger })
    | null)?.adjustmentLedger;
  const adjustmentCount = adjustmentLedger?.adjustments?.length ?? 0;
  const isRegeneratingWithAdjustments = isRunning && adjustmentCount > 0;

  const es = language === 'es';
  const company = pipelineInput?.company.name ?? pendingRun?.input.company.name;
  // Mensajes de avance del servidor, tal como llegaron (`**detalle**` por línea).
  const messages = streamedContent
    .split('\n\n')
    .map((line) =>
      line
        .replace(/^\*\*|\*\*$/g, '')
        .replace(/^Pass \d\/\d — /, '')
        .trim(),
    )
    .filter(Boolean);
  const outputs = pipelineInput?.outputOptions;


  return (
    <div data-lenis-prevent className="styled-scrollbar h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[1240px] px-5 pb-20 pt-8 md:px-9">
        {!pipelineInput && !isRunning ? (
          <>
            <SectionHeader
              titleAs="h1"
              title={es ? 'Informe NIIF' : 'IFRS report'}
              subtitle={
                es
                  ? 'No hay ningún informe en preparación.'
                  : 'There is no report in preparation.'
              }
              actions={
                !pendingRun && (
                  <Button onClick={() => openIntakeForType('niif_report')}>
                    {es ? 'Preparar informe NIIF' : 'Prepare IFRS report'}
                  </Button>
                )
              }
            />
            {/*
              Reanudación tras recargar o cerrar la pestaña. No se relanza sola:
              la corrida cuesta minutos y dinero, así que exige un clic.
            */}
            {pendingRun && (
              <div className="mt-8 bg-notice px-4 py-3 text-sm text-n-1000">
                <h2 className="font-heading text-lg">
                  {es
                    ? `Quedó sin terminar el informe de ${pendingRun.input.company.name}`
                    : `The report for ${pendingRun.input.company.name} was left unfinished`}
                </h2>
                <p className="mt-1 max-w-2xl leading-body">
                  {es
                    ? 'La página se recargó o se cerró antes de terminar. Puede volver a generarlo con los datos que ya había cargado.'
                    : 'The page was reloaded or closed before it finished. You can generate it again with the data you had already loaded.'}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button onClick={resumePendingRun}>
                    {es ? 'Volver a generar' : 'Generate again'}
                  </Button>
                  <Button variant="secondary" onClick={clearPendingRun}>
                    {es ? 'Descartar' : 'Discard'}
                  </Button>
                </div>
              </div>
            )}
          </>
        ) : (
          <PipelineProgress
            state={pipelineState}
            language={language}
            company={company}
            period={pipelineInput?.fiscalPeriod}
            messages={messages}
            audit={outputs?.auditPipeline ?? false}
            quality={outputs?.metaAudit ?? false}
            stopped={failure !== null}
          >
            {isRegeneratingWithAdjustments && (
              <p role="status" className="mt-4 text-sm text-n-1000">
                {es
                  ? `Se está volviendo a generar con ${adjustmentCount} ${adjustmentCount === 1 ? 'ajuste' : 'ajustes'} al balance.`
                  : `It is being generated again with ${adjustmentCount} ${adjustmentCount === 1 ? 'adjustment' : 'adjustments'} to the trial balance.`}
              </p>
            )}

            {failure && (
              <PhaseFailureNotice
                failure={failure}
                language={language}
                reviewOpen={showRepair}
                onRetry={() => handleResumePhase(failure.phase)}
                onChangeData={handleChangeData}
                onToggleReview={handleToggleRepair}
                onShowReport={lastCompletedReport ? handleShowReport : null}
              />
            )}

            {/*
              Diferencias que encontró el validador contable. Se muestran aunque
              la corrida haya terminado bien, que es precisamente el caso
              peligroso.
            */}
            {validationWarnings.length > 0 && failure?.phase !== 'niif' && (
              <div
                role="status"
                aria-live="polite"
                className="mt-6 bg-notice px-4 py-3 text-sm text-n-1000"
              >
                <h2 className="font-heading text-lg">
                  {es
                    ? `La validación contable encontró ${validationWarnings.length} ${validationWarnings.length === 1 ? 'salvedad' : 'salvedades'}`
                    : `The accounting validation found ${validationWarnings.length} ${validationWarnings.length === 1 ? 'exception' : 'exceptions'}`}
                </h2>
                <p className="mt-1 max-w-3xl leading-body">
                  {es
                    ? 'Hay diferencias entre el informe y el balance de origen. Revíselas antes de firmar los estados financieros.'
                    : 'There are differences between the report and the source trial balance. Review them before signing the financial statements.'}
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {validationWarnings.map((w, i) => (
                    <li key={`${i}-${w.slice(0, 40)}`} className="whitespace-pre-wrap break-words">
                      {w}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {showRepair && pipelineInput && failure && (
              <div id="repair-chat-panel" className="mt-6">
              <RepairChat
                context={{
                  errorMessage: phaseFailureText(failure, language),
                  rawCsv: pipelineInput.rawData ?? null,
                  language,
                  companyName: pipelineInput.company?.name,
                  period: pipelineInput.fiscalPeriod,
                  conversationId: repairConvId,
                }}
                // I5-9: la sesión nueva del Doctor arranca con los ajustes
                // que la corrida vigente ya aplicó (el Doctor revalida sobre
                // el mismo balance que procesó /niif y no los re-propone).
                confirmedAdjustments={(pipelineInput as NiifRunIntake).adjustmentLedger?.adjustments}
                onMarkProvisional={handleMarkProvisional}
                onRegenerateWithAdjustments={handleRegenerateWithAdjustments}
                onClose={() => setShowRepair(false)}
                language={language}
                // Phase 3 P1 fix #4: el provisional flag vive en el pipelineInput
                // como campo runtime (no declarado en NiifReportIntake). Lo
                // pasamos al chat para que el autosave del hook lo persista en DB.
                provisional={
                  (pipelineInput as NiifReportIntake & { provisional?: ProvisionalFlag })
                    ?.provisional ?? null
                }
              />
              </div>
            )}
          </PipelineProgress>
        )}
      </div>
    </div>
  );
}
