import { NextResponse } from 'next/server';
import { requireAuthSession } from '@/lib/auth/require-session';
import { financialAuditRequestSchema } from '@/lib/validation/schemas';
import { orchestrateAudit } from '@/lib/agents/financial/audit/orchestrator';
import { deriveReportIntegrity } from '@/lib/agents/financial/audit/integrity';
import { resolveClientPreprocessed } from '@/lib/reports/client-preprocessed';
import { resolveAuditedReport } from '@/lib/reports/audited-report';
import type { PreprocessedBalance } from '@/lib/preprocessing/trial-balance';
import type { FinancialReport } from '@/lib/agents/financial/types';
import type { AuditProgressEvent } from '@/lib/agents/financial/audit/types';
import { toFriendlyError } from '@/lib/agents/utils/gateway-errors';
import { createSafeSse, type SafeSse } from '@/lib/api/sse-safe';
import { resolvePersistedReport } from '@/lib/reports/persisted-report-request';
import { resolveReportWorkspaceId } from '@/lib/reports/financial-report-store';
import { withServerRenderedPersisted } from '@/lib/reports/part-markdown';
import {
  AUDIT_IN_PROGRESS_CODE,
  AUDIT_IN_PROGRESS_RETRY_SECONDS,
  auditGenerationOptionsSchema,
  auditInProgressMessage,
  generateOrReuseAuditResult,
} from '@/lib/reports/audit-result-idempotency';
import type { AuditReport } from '@/lib/agents/financial/audit/types';

// ---------------------------------------------------------------------------
// POST /api/financial-audit
// ---------------------------------------------------------------------------
// Accepts a FinancialReport (output from /api/financial-report) and runs
// 4 auditors in parallel to validate against Colombian 2026 regulations:
//   1. NIIF Auditor — NIC/NIIF compliance
//   2. Tax Auditor — Estatuto Tributario compliance
//   3. Legal Auditor — Corporate governance / commercial law
//   4. Fiscal Reviewer — ISA/NIA statutory audit opinion
//
// Returns consolidated findings, compliance scores, and formal opinion.
//
// Integridad (auditoria-calidad-03 / -07): el cuerpo puede traer
// `preprocessed` (round-trip JSON de /niif, revivido y validado aquí) y el
// informe completo con sus banderas de reconciliación / emitibilidad. Esas
// señales se leen ANTES de que el esquema de validación las descarte y sólo
// pueden degradar la opinión (nunca producir una favorable).
//
// Procedencia servidor (Parte IV): con `reportRef` (la referencia que devuelve
// /consolidate) los auditores examinan la versión persistida del workspace de
// la sesión —con su balance re-derivado—, y el resultado se guarda atado a
// ESA versión ANTES de responder. La respuesta añade `auditRef`, la referencia
// con la que /export lo incluye; un resultado parcial (`auditComplete: false`)
// o no persistido se muestra pero no se exporta. El informe y las cifras del
// cuerpo se ignoran. Sin referencia se conserva el camino anterior y el
// resultado no queda persistido.
//
// Idempotencia: por referencia, repetir la petición devuelve el resultado
// completo ya emitido para esa versión (`reused: true`, misma forma y mismos
// eventos SSE) sin correr los agentes, y una petición simultánea espera a la
// que está en curso. `regenerate: true` pide uno nuevo. Si la espera se agota:
// 409 AUDIT_RESULT_IN_PROGRESS con Retry-After (en SSE, evento `error`).
// ---------------------------------------------------------------------------

export const maxDuration = 300;

/** Espera a otra petición en curso; deja margen para responder. */
const WAIT_SECONDS = 240;

export async function POST(req: Request) {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;

  try {
    const body = await req.json();

    const persisted = await resolvePersistedReport(body);
    if (persisted.kind === 'error') return persisted.response;
    if (persisted.kind === 'ok') return await auditPersisted(req, body, persisted);

    const parsed = financialAuditRequestSchema.safeParse(body);

    if (!parsed.success) {
      const errors = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
      return NextResponse.json(
        { error: 'Invalid request format.', details: errors },
        { status: 400 },
      );
    }

    const { language, auditFocus } = parsed.data;

    const rawBody = body as { preprocessed?: unknown; report?: unknown; adjustmentLedger?: unknown };
    // Cross-dep P1: el preprocesado de /niif se re-deriva desde sus filas con
    // el ledger confirmado de la petición; alterado → 422 antes de auditar.
    const client = resolveClientPreprocessed(rawBody.preprocessed, rawBody.adjustmentLedger);
    if (!client.ok) return client.response;
    const preprocessed: PreprocessedBalance | undefined = client.preprocessed;
    // I5-1: los auditores leen el consolidado que produce el servidor desde el
    // JSON de las Partes I–III (con sus veredictos y el preprocesado
    // re-derivado), no el Markdown recibido; las banderas de integridad salen
    // de ese mismo informe (sólo endurecen las del cliente).
    const audited = resolveAuditedReport(
      { ...(rawBody.report as object), company: parsed.data.report.company },
      client,
      language,
    );
    if (!audited.ok) return audited.response;
    const typedReport: FinancialReport = audited.report;
    const integrity = deriveReportIntegrity(typedReport, preprocessed);

    const stream =
      req.headers.get('X-Stream') === 'true' ||
      new URL(req.url).searchParams.get('stream') === '1';

    if (stream) {
      return handleStreaming(language, (sse) => orchestrateAudit(
        { report: typedReport, language, auditFocus },
        { onProgress: (event) => sse.send('progress', event), preprocessed, integrity },
      ));
    }

    const auditReport = await orchestrateAudit(
      {
        report: typedReport,
        language,
        auditFocus,
      },
      { preprocessed, integrity },
    );

    return NextResponse.json(auditReport);
  } catch (error) {
    console.error(
      '[financial-audit] API error:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { error: 'Internal server error during audit.' },
      { status: 500 },
    );
  }
}

/** Evento SSE `error` con código propio (p. ej. otra petición en curso). */
class AuditStreamError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}

/** Emite por SSE el progreso y, al final, el resultado que devuelve `run`. */
function handleStreaming(language: 'es' | 'en', run: (sse: SafeSse) => Promise<unknown>) {
  const readableStream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // createSafeSse: serializa BigInt y absorbe enqueue/close sobre un
      // controller cancelado (cliente desconectado bajo Fluid Compute).
      const sse = createSafeSse(controller);

      try {
        sse.send('result', await run(sse));
      } catch (error) {
        console.error(
          '[financial-audit] Pipeline error:',
          error instanceof Error ? error.message : error,
        );
        const friendly = error instanceof AuditStreamError ? error : toFriendlyError(error, language);
        sse.send('error', {
          error:
            language === 'en' ? 'Error during audit.' : 'Error durante la auditoria.',
          detail: friendly.message,
          code: friendly.code,
        });
      } finally {
        sse.close();
      }
    },
  });

  return new Response(readableStream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}

// ---------------------------------------------------------------------------
// Parte IV sobre la versión persistida
// ---------------------------------------------------------------------------

type PersistedResolution = Extract<Awaited<ReturnType<typeof resolvePersistedReport>>, { kind: 'ok' }>;

async function auditPersisted(
  req: Request,
  body: unknown,
  persisted: PersistedResolution,
): Promise<Response> {
  const raw = (body && typeof body === 'object' ? body : {}) as { language?: unknown; auditFocus?: unknown };
  const options = auditGenerationOptionsSchema.safeParse(raw);
  if (!options.success) {
    return NextResponse.json(
      { error: 'Invalid request format.', details: options.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) },
      { status: 400 },
    );
  }
  const language: 'es' | 'en' = raw.language === 'en' || raw.language === 'es' ? raw.language : persisted.language;
  // El enfoque entra textual en el prompt de los cuatro auditores y no queda en
  // el sobre ni en el sello: un resultado persistido con él saldría "producido
  // sobre esta versión" dirigido por una instrucción del cliente. La UI no lo
  // envía por esta vía; el camino no verificado lo sigue aceptando.
  if (raw.auditFocus !== undefined && raw.auditFocus !== null && raw.auditFocus !== '') {
    return NextResponse.json(
      { error: 'auditFocus is not accepted for a persisted audit.', code: 'AUDIT_FOCUS_NOT_ALLOWED' },
      { status: 400 },
    );
  }
  const { preprocessed, provenance } = persisted;
  // Lo mismo que /export imprimiría de esta versión: Partes I–III
  // re-renderizadas por el servidor desde su JSON, con su balance.
  const report = withServerRenderedPersisted(persisted.report, preprocessed, language);
  const integrity = deriveReportIntegrity(report, preprocessed);
  const workspaceId = await resolveReportWorkspaceId();

  // Los agentes corren como mucho una vez por identidad; el resultado se
  // guarda antes de anunciarse, así que `auditRef` ya se puede exportar.
  const run = (sse?: SafeSse) => generateOrReuseAuditResult<AuditReport>({
    workspaceId,
    key: {
      part: 'iv',
      reportRef: { reportId: provenance.reportId, reportHash: provenance.reportHash },
      auditRef: null,
      language,
    },
    regenerate: options.data.regenerate === true,
    companyName: report.company?.name,
    generate: () => orchestrateAudit(
      { report, language },
      {
        ...(sse ? { onProgress: (event: AuditProgressEvent) => sse.send('progress', event) } : {}),
        preprocessed,
        integrity,
      },
    ),
    maxDurationSeconds: maxDuration,
    waitSeconds: WAIT_SECONDS,
    signal: req.signal,
    // Mantiene viva la conexión mientras se espera a otra petición.
    onWaiting: () => sse?.send('waiting', {}),
  });

  const stream =
    req.headers.get('X-Stream') === 'true' || new URL(req.url).searchParams.get('stream') === '1';
  if (stream) {
    return handleStreaming(language, async (sse) => {
      const outcome = await run(sse);
      if (outcome.kind === 'in_progress') {
        throw new AuditStreamError(auditInProgressMessage(language), AUDIT_IN_PROGRESS_CODE);
      }
      if (outcome.kind === 'reused') replayProgress(outcome.result, sse);
      return auditPayload(outcome);
    });
  }

  const outcome = await run();
  if (outcome.kind === 'in_progress') {
    return NextResponse.json(
      { error: auditInProgressMessage(language), code: AUDIT_IN_PROGRESS_CODE },
      { status: 409, headers: { 'Retry-After': String(AUDIT_IN_PROGRESS_RETRY_SECONDS) } },
    );
  }
  return NextResponse.json(auditPayload(outcome));
}

type FinishedAudit = Exclude<Awaited<ReturnType<typeof generateOrReuseAuditResult<AuditReport>>>, { kind: 'in_progress' }>;

/** Cuerpo de la respuesta: el mismo, generado o reutilizado, más `reused`. */
function auditPayload(outcome: FinishedAudit): Record<string, unknown> {
  if (outcome.kind === 'reused') {
    return {
      ...outcome.result,
      auditRef: outcome.ref,
      auditComplete: true,
      persistence: { status: 'persisted' },
      reused: true,
      issuedAt: outcome.createdAt,
    };
  }
  const { persisted } = outcome;
  return {
    ...outcome.result,
    auditComplete: outcome.complete,
    ...(persisted.status === 'persisted'
      ? { auditRef: persisted.ref, persistence: { status: 'persisted' } }
      : { persistence: { status: 'not_persisted', reason: persisted.reason } }),
    reused: false,
  };
}

/** Los eventos finales que vería una ejecución normal, con los puntajes guardados. */
function replayProgress(audit: AuditReport, sse: SafeSse): void {
  const send = (event: AuditProgressEvent) => sse.send('progress', event);
  send({ type: 'audit_start', auditors: audit.auditorResults.map((r) => r.auditorName) });
  for (const r of audit.auditorResults) {
    send({ type: 'auditor_complete', domain: r.domain, name: r.auditorName, score: r.complianceScore });
  }
  send({ type: 'done' });
}
