import 'server-only';
import { hayBase } from '@/lib/config/modo-sin-base';
import { z } from 'zod';

import type { AuditReport } from '@/lib/agents/financial/audit/types';
import type { QualityAssessment } from '@/lib/agents/financial/quality/types';
import { runWithTelemetryContext } from '@/lib/db/telemetry';
import { loadAuditResult, persistAuditResult, type PersistAuditResultOutcome } from './audit-result-store';
import { claimAuditSlot, readAuditSlot, releaseAuditSlot, type AuditSlot } from './audit-result-slot';
import {
  auditGenerationSlotId,
  auditResultAnswers,
  buildAuditResultVersion,
  type AuditGenerationKey,
  type AuditResultData,
  type AuditResultRef,
} from './audit-result-version';

// ---------------------------------------------------------------------------
// Generación idempotente de las Partes IV y V
// ---------------------------------------------------------------------------
// Reintentar una petición por `reportRef` devuelve el resultado completo ya
// emitido para la misma identidad (versión, contrato, idioma y, en la Parte V,
// la misma Parte IV) en vez de volver a pagar los agentes y obtener otro
// veredicto. Dos peticiones a la vez corren los agentes una vez: la segunda
// espera el resultado de la primera. `regenerate: true` pide uno nuevo.
//
// La reserva evita costo doble, no protege datos: si el almacenamiento de la
// reserva falla se genera como antes, y un dueño con la reserva vencida guarda
// su resultado igualmente (fila propia) sin pisar la reserva de otro.
// ---------------------------------------------------------------------------

export const AUDIT_IN_PROGRESS_CODE = 'AUDIT_RESULT_IN_PROGRESS';
export const AUDIT_IN_PROGRESS_RETRY_SECONDS = 5;

/** Opciones propias del camino por referencia. */
export const auditGenerationOptionsSchema = z.object({ regenerate: z.boolean().optional() });

const POLL_MS = 2_000;
/** Cubre el desfase de reloj entre instancias y el guardado final. */
const LEASE_MARGIN_MS = 60_000;

type AuditResultPayload = AuditReport | QualityAssessment;

export type AuditGenerationOutcome<T extends AuditResultPayload> =
  | { kind: 'reused'; result: T; ref: AuditResultRef; createdAt: string }
  | { kind: 'generated'; result: T; complete: boolean; persisted: PersistAuditResultOutcome }
  /** Otra petición sigue generando y ya no queda tiempo para esperarla. */
  | { kind: 'in_progress' };

export interface AuditGenerationArgs<T extends AuditResultPayload> {
  workspaceId: string | null;
  key: AuditGenerationKey;
  /** Parte V: ¿la Parte IV que lee es completa? */
  auditComplete?: boolean;
  regenerate: boolean;
  companyName?: string;
  /** Corre los agentes. */
  generate: () => Promise<T>;
  /** `maxDuration` de la ruta: ninguna ejecución viva dura más, así que la reserva vence después. */
  maxDurationSeconds: number;
  /**
   * Cuánto espera a otra petición. Sólo releva a la que falló durante el primer
   * cuarto: más tarde a los agentes no les quedaría tiempo de función.
   */
  waitSeconds: number;
  /** Desconexión del cliente: corta la espera, nunca una generación en curso. */
  signal?: AbortSignal;
  onWaiting?: () => void;
}

function logStoreError(step: string, err: unknown): void {
  // Sin el mensaje: el del driver puede llevar los parámetros SQL.
  console.error(`[reports/audit-result-idempotency] ${step}:`, err instanceof Error ? err.name : 'unknown');
}

/**
 * Una línea estructurada por petición. No va a `agent_telemetry`: esa tabla es
 * por llamada LLM y una fila sin llamada inflaría el denominador de las tasas
 * de fallback y de cierre anómalo, además de aparentar un consumo. Las
 * llamadas reales de una generación siguen quedando allí.
 */
function logOutcome(args: AuditGenerationArgs<AuditResultPayload>, startedAt: number, fields: Record<string, unknown>) {
  console.info(`[audit-result] ${JSON.stringify({
    part: args.key.part,
    reportId: args.key.reportRef.reportId,
    workspaceId: args.workspaceId,
    regenerate: args.regenerate,
    elapsedMs: Date.now() - startedAt,
    ...fields,
  })}`);
}

function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
  });
}

async function loadReusable(
  workspaceId: string,
  ref: AuditResultRef,
  key: AuditGenerationKey,
): Promise<AuditResultData | null> {
  const loaded = await loadAuditResult(workspaceId, ref, key.part);
  return loaded.ok && auditResultAnswers(loaded.data, key) ? loaded.data : null;
}

export async function generateOrReuseAuditResult<T extends AuditResultPayload>(
  args: AuditGenerationArgs<T>,
): Promise<AuditGenerationOutcome<T>> {
  const startedAt = Date.now();
  const { workspaceId, key } = args;

  const run = async (held: { slotId: string; token: string; previous: AuditResultRef | null } | null) => {
    let vigente = held?.previous ?? null;
    try {
      // Los agentes miden contra el tenant y la versión auditada; en SSE ya no
      // hay request del que leer la sesión.
      const result = await runWithTelemetryContext(
        { workspaceId, reportId: key.reportRef.reportId },
        args.generate,
      );
      const version = buildAuditResultVersion({
        ...key, auditComplete: args.auditComplete, result,
      });
      const persisted = await persistAuditResult({ workspaceId, version, companyName: args.companyName });
      // Un resultado parcial o sin guardar no pasa a ser el vigente.
      if (persisted.status === 'persisted' && persisted.complete) vigente = persisted.ref;
      logOutcome(args, startedAt, {
        outcome: 'generated',
        complete: version.complete,
        resultId: persisted.status === 'persisted' ? persisted.ref.resultId : null,
      });
      return { kind: 'generated' as const, result, complete: version.complete, persisted };
    } finally {
      // También cuando los agentes fallan: el siguiente intento no espera el vencimiento.
      if (held && workspaceId) {
        try {
          await releaseAuditSlot({ workspaceId, slotId: held.slotId, token: held.token, result: vigente });
        } catch (err) {
          logStoreError('no se pudo soltar la reserva', err);
        }
      }
    }
  };

  if (!hayBase() || !workspaceId) return run(null);

  const slotId = auditGenerationSlotId(workspaceId, key);
  const waitMs = args.waitSeconds * 1000;
  const leaseMs = args.maxDurationSeconds * 1000 + LEASE_MARGIN_MS;
  // `regenerate` descarta el resultado vigente AL LLEGAR, no el que emita entre
  // tanto otra petición: dos regeneraciones a la vez comparten el nuevo.
  let rejectedId: string | null | undefined;
  let waited = false;

  for (;;) {
    let slot: AuditSlot | null = null;
    let readable = true;
    try {
      slot = await readAuditSlot(workspaceId, slotId);
    } catch (err) {
      logStoreError('no se pudo leer la reserva', err);
      if (!waited) return run(null);
      readable = false; // Había otra generación en curso: seguir esperando.
    }
    if (rejectedId === undefined) rejectedId = args.regenerate ? slot?.result?.resultId ?? null : null;

    if (slot?.result && slot.result.resultId !== rejectedId) {
      const data = await loadReusable(workspaceId, slot.result, key);
      if (data) {
        logOutcome(args, startedAt, { outcome: 'reused', resultId: slot.result.resultId });
        return { kind: 'reused', result: data.result as T, ref: slot.result, createdAt: data.createdAt };
      }
      rejectedId = slot.result.resultId;
    }

    const elapsed = Date.now() - startedAt;
    const free = readable && (slot?.leaseExpiresAt == null || slot.leaseExpiresAt <= Date.now());
    if (free && elapsed <= waitMs / 4) {
      let token: string | null = null;
      try {
        token = await claimAuditSlot({ workspaceId, slotId, current: slot, leaseMs });
      } catch (err) {
        logStoreError('no se pudo tomar la reserva', err);
        return run(null);
      }
      // `slot.result` sigue siendo el vigente: la toma exige el token leído.
      if (token) return run({ slotId, token, previous: slot?.result ?? null });
    }

    if ((free && elapsed > waitMs / 4) || elapsed + POLL_MS > waitMs || args.signal?.aborted) {
      logOutcome(args, startedAt, { outcome: 'in_progress' });
      return { kind: 'in_progress' };
    }
    waited = true;
    args.onWaiting?.();
    await sleep(POLL_MS, args.signal);
  }
}

/** Mensaje de la respuesta cuando otra petición sigue generando el resultado. */
export function auditInProgressMessage(language: 'es' | 'en'): string {
  return language === 'en'
    ? 'This same audit is already being generated by another request. Retry in a few seconds to receive its result.'
    : 'Esta misma auditoría ya se está generando en otra solicitud. Reintente en unos segundos para recibir su resultado.';
}
