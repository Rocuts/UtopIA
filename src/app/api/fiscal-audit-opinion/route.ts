import { NextResponse } from 'next/server';
import { requireAuthSession } from '@/lib/auth/require-session';
import { fiscalAuditOpinionRequestSchema } from '@/lib/validation/schemas';
import { orchestrateFiscalOpinion } from '@/lib/agents/financial/fiscal-opinion/orchestrator';
import type { FinancialReport } from '@/lib/agents/financial/types';
import type {
  FiscalOpinionProgressEvent,
  FiscalOpinionRequest,
} from '@/lib/agents/financial/fiscal-opinion/types';
import { createSafeSse } from '@/lib/api/sse-safe';
import { toFriendlyError } from '@/lib/agents/utils/gateway-errors';
import { resolveClientPreprocessed } from '@/lib/reports/client-preprocessed';
import { resolveAuditedReport } from '@/lib/reports/audited-report';
import type { PreprocessedBalance } from '@/lib/preprocessing/trial-balance';
import { resolvePersistedReport } from '@/lib/reports/persisted-report-request';
import { resolveReportWorkspaceId } from '@/lib/reports/financial-report-store';
import { loadBoundAuditResults } from '@/lib/reports/audit-result-store';
import { parseAuditResultRef } from '@/lib/reports/audit-result-version';
import { withServerRenderedPersisted } from '@/lib/reports/part-markdown';
import { isProvisionalDraft } from '@/lib/reports/provenance-stamp';

// ---------------------------------------------------------------------------
// POST /api/fiscal-audit-opinion
// ---------------------------------------------------------------------------
// Accepts a FinancialReport and produces a
// formal Dictamen del Revisor Fiscal through a hybrid 4-agent pipeline:
//
//   [Going Concern Evaluator]   ──┐
//   [Misstatement Reviewer]     ──┼──→ [Opinion Drafter]
//   [Compliance Checker]        ──┘
//
// 3 evaluators run in PARALLEL, then the Opinion Drafter runs sequentially
// with all three outputs to produce the formal dictamen.
//
// Supports SSE streaming via X-Stream: true header for real-time progress.
//
// Procedencia servidor: con `reportRef` se dictamina la versión persistida del
// workspace de la sesión y, con `auditRef`, la Parte IV persistida y completa
// que examinó ESA versión. El texto de una Parte IV nunca se toma del cuerpo:
// dirigiría la opinión con contenido que el servidor no produjo.
// ---------------------------------------------------------------------------

export const maxDuration = 300; // 5 minutes

export async function POST(req: Request) {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;

  try {
    const body = await req.json();

    if (body && typeof body === 'object' && (body as { auditReport?: unknown }).auditReport) {
      return NextResponse.json(
        {
          error: 'auditReport is not accepted: send reportRef and auditRef of the persisted results.',
          code: 'AUDIT_REPORT_NOT_ACCEPTED',
        },
        { status: 400 },
      );
    }
    const persisted = await resolvePersistedReport(body);
    if (persisted.kind === 'error') return persisted.response;
    if (persisted.kind === 'ok') return await opinionOnPersisted(req, body, persisted);

    const parsed = fiscalAuditOpinionRequestSchema.safeParse(body);

    if (!parsed.success) {
      const errors = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
      return NextResponse.json(
        { error: 'Invalid request format.', details: errors },
        { status: 400 },
      );
    }

    const { language, instructions } = parsed.data;

    // `preprocessed` (round-trip JSON de /niif) alimenta cifras deterministas
    // del dictamen (umbral SAGRILAFT, reclasificaciones, comparativos). Se
    // revive y se RE-DERIVA desde sus filas con el ledger confirmado de la
    // petición (cross-dep P1): forma inválida → 400, totales alterados → 422.
    const client = resolveClientPreprocessed(
      (body as { preprocessed?: unknown }).preprocessed,
      (body as { adjustmentLedger?: unknown }).adjustmentLedger,
    );
    if (!client.ok) return client.response;
    const preprocessed: PreprocessedBalance | undefined = client.preprocessed;

    // I5-1: los evaluadores leen el consolidado que produce el servidor desde
    // el JSON de las Partes I–III (con sus veredictos), no el Markdown recibido.
    const audited = resolveAuditedReport(
      { ...((body as { report: object }).report), company: parsed.data.report.company },
      client,
      language,
    );
    if (!audited.ok) return audited.response;
    const typedReport: FinancialReport = audited.report;

    // Auto-fill comparativePeriod when the source FinancialReport carries
    // detectedPeriods >= 2 but no comparativePeriod is set on report.company.
    {
      const reportCompany = typedReport.company as {
        detectedPeriods?: string[];
        fiscalPeriod: string;
        comparativePeriod?: string;
      };
      const detected = reportCompany.detectedPeriods;
      if (detected && detected.length >= 2 && !reportCompany.comparativePeriod) {
        const inferred = detected.find((p) => p !== reportCompany.fiscalPeriod);
        if (inferred) reportCompany.comparativePeriod = inferred;
      }
    }

    return await respond(req, { report: typedReport, language, instructions, preprocessed });
  } catch (error) {
    console.error(
      '[fiscal-audit-opinion] API error:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { error: 'Internal server error during fiscal opinion generation.' },
      { status: 500 },
    );
  }
}

// ---------------------------------------------------------------------------
// Dictamen sobre la versión persistida
// ---------------------------------------------------------------------------

async function opinionOnPersisted(
  req: Request,
  body: unknown,
  persisted: Extract<Awaited<ReturnType<typeof resolvePersistedReport>>, { kind: 'ok' }>,
): Promise<Response> {
  const raw = body as { language?: unknown; instructions?: unknown; auditRef?: unknown };
  // Entrarían textuales en los cuatro prompts de un dictamen que se presenta
  // como hecho sobre la versión del servidor (igual que `auditFocus`).
  if (raw.instructions !== undefined && raw.instructions !== null && raw.instructions !== '') {
    return NextResponse.json(
      { error: 'instructions is not accepted for a persisted report.', code: 'INSTRUCTIONS_NOT_ALLOWED' },
      { status: 400 },
    );
  }
  const auditRef = parseAuditResultRef(raw.auditRef);
  if (auditRef.kind === 'invalid') {
    return NextResponse.json({ error: 'Invalid auditRef.', code: 'AUDIT_RESULT_REF_INVALID' }, { status: 400 });
  }
  const { preprocessed, provenance } = persisted;
  const bound = await loadBoundAuditResults({
    workspaceId: await resolveReportWorkspaceId(),
    reportRef: { reportId: provenance.reportId, reportHash: provenance.reportHash },
    auditRef: auditRef.kind === 'ok' ? auditRef.ref : null,
    qualityRef: null,
  });
  if (!bound.ok) return NextResponse.json({ error: bound.error, code: bound.code }, { status: bound.status });

  const language = raw.language === 'en' || raw.language === 'es' ? raw.language : persisted.language;
  return respond(req, {
    report: withServerRenderedPersisted(persisted.report, preprocessed, language),
    auditReport: bound.audit ?? undefined,
    language,
    preprocessed,
    ...(isProvisionalDraft(persisted.report)
      ? {
          integrity: {
            status: 'con_bloqueantes' as const,
            motivos: ['El informe NIIF es un BORRADOR con la validación pendiente.'],
          },
        }
      : {}),
  });
}

async function respond(req: Request, request: FiscalOpinionRequest): Promise<Response> {
  const stream =
    req.headers.get('X-Stream') === 'true' || new URL(req.url).searchParams.get('stream') === '1';
  return stream ? handleStreaming(request) : NextResponse.json(await orchestrateFiscalOpinion(request));
}

// ---------------------------------------------------------------------------
// SSE streaming handler
// ---------------------------------------------------------------------------

function handleStreaming(request: FiscalOpinionRequest) {
  const readableStream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const sse = createSafeSse(controller);

      try {
        const fiscalOpinion = await orchestrateFiscalOpinion(
          request,
          {
            onProgress: (event: FiscalOpinionProgressEvent) => {
              sse.send('progress', event);
            },
          },
        );
        sse.send('result', fiscalOpinion);
      } catch (error) {
        console.error(
          '[fiscal-audit-opinion] Pipeline error:',
          error instanceof Error ? error.message : error,
        );
        sse.send('error', {
          error: 'Error during fiscal opinion generation.',
          detail: toFriendlyError(error).message,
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
