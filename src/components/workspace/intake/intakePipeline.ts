/**
 * Informe especializado que lanza el asistente genérico.
 *
 * Los endpoints existían, pero la interfaz abría una consulta de chat en su
 * lugar. Este módulo arma la solicitud y consume el stream; no conoce React.
 */

import { consumeSSE } from '@/lib/sse/consume';
import type { UnidadMonetaria } from '@/lib/upload/ingest-directives';
import type { GenericChatCaseType, GenericChatIntake } from './intakeMessage';

export interface IntakePipeline {
  endpoint: string;
  body: Record<string, unknown>;
}

export interface PipelineSource {
  /** Texto del documento leído; `null` si la persona llenó el formulario a mano. */
  rawText: string | null;
  /** Unidad que confirmó la persona cuando el archivo declara miles o millones. */
  unidad: UnidadMonetaria | null;
}

/**
 * `null`: no hay informe especializado para ese caso desde la interfaz. El
 * dictamen de revisoría fiscal parte de un informe NIIF ya emitido, no de un
 * documento, así que se atiende como consulta.
 */
const ENDPOINTS: Record<GenericChatCaseType, { endpoint: string; dataField: string } | null> = {
  tax_planning: { endpoint: '/api/tax-planning', dataField: 'rawData' },
  transfer_pricing: { endpoint: '/api/transfer-pricing', dataField: 'rawData' },
  business_valuation: { endpoint: '/api/business-valuation', dataField: 'financialData' },
  tax_reconciliation: { endpoint: '/api/tax-reconciliation', dataField: 'rawData' },
  feasibility_study: { endpoint: '/api/feasibility-study', dataField: 'projectData' },
  fiscal_audit_opinion: null,
};

const UNIT_INSTRUCTION: Record<'es' | 'en', Record<UnidadMonetaria, string>> = {
  es: {
    pesos: 'UNIDAD CONFIRMADA POR EL USUARIO: las cifras del documento están en pesos, aunque su encabezado diga otra cosa.',
    miles: 'UNIDAD CONFIRMADA POR EL USUARIO: las cifras del documento están en miles de pesos. Exprésalas en pesos (× 1.000).',
    millones: 'UNIDAD CONFIRMADA POR EL USUARIO: las cifras del documento están en millones de pesos. Exprésalas en pesos (× 1.000.000).',
  },
  en: {
    pesos: 'UNIT CONFIRMED BY THE USER: the figures in the document are in pesos, even if its heading says otherwise.',
    miles: 'UNIT CONFIRMED BY THE USER: the figures in the document are in thousands of pesos. State them in pesos (× 1,000).',
    millones: 'UNIT CONFIRMED BY THE USER: the figures in the document are in millions of pesos. State them in pesos (× 1,000,000).',
  },
};

/** Solicitud del informe, o `null` si el caso se atiende como consulta de chat. */
export function buildIntakePipeline(
  intake: GenericChatIntake,
  source: PipelineSource,
  language: 'es' | 'en',
): IntakePipeline | null {
  const target = ENDPOINTS[intake.caseType];
  if (!target) return null;

  const notes = intake.specialInstructions?.trim() ?? '';
  const isProject = intake.caseType === 'feasibility_study';
  // Un proyecto puede no tener documento: su descripción es el dato de partida.
  const data = source.rawText?.trim() ? source.rawText : isProject ? notes : '';
  if (!data) return null;

  const optional = (value: string | undefined) => value?.trim() || undefined;
  const { company } = intake;
  const sector = optional(company.sector);
  if (isProject && !sector) return null;

  const instructions = [source.unidad ? UNIT_INSTRUCTION[language][source.unidad] : '', notes]
    .filter(Boolean)
    .join('\n\n');

  return {
    endpoint: target.endpoint,
    body: {
      [target.dataField]: data,
      language,
      ...(instructions ? { instructions } : {}),
      ...(isProject
        ? {
            project: {
              projectName: company.name.trim(),
              description:
                notes ||
                (language === 'es' ? 'Descrito en el documento adjunto.' : 'Described in the attached document.'),
              sector,
              city: optional(company.city),
              nit: optional(company.nit),
            },
          }
        : {
            company: {
              name: company.name.trim(),
              nit: company.nit.trim(),
              entityType: company.entityType,
              sector,
              city: optional(company.city),
              legalRepresentative: optional(company.legalRepresentative),
              accountant: optional(company.accountant),
              fiscalPeriod: intake.period.trim(),
            },
          }),
    },
  };
}

/** Texto legible de un evento de avance; los cinco procesos usan formas distintas. */
export function pipelineProgressText(event: unknown): string | null {
  if (!event || typeof event !== 'object') return null;
  const e = event as Record<string, unknown>;
  for (const key of ['detail', 'label', 'name'] as const) {
    if (typeof e[key] === 'string' && e[key].trim()) return e[key];
  }
  return null;
}

/** Error con un motivo que se puede mostrar a la persona. */
export class IntakePipelineError extends Error {}

/** Ejecuta el informe y devuelve su Markdown. Lanza si termina sin resultado. */
export async function runIntakePipeline(
  pipeline: IntakePipeline,
  { signal, onProgress }: { signal: AbortSignal; onProgress: (text: string) => void },
): Promise<string> {
  const response = await fetch(pipeline.endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Stream': 'true' },
    body: JSON.stringify(pipeline.body),
    signal,
  });

  if (!response.ok) {
    // 422: el servidor explica qué dato impide el análisis (p. ej. un año sin UVT).
    const payload = (await response.json().catch(() => null)) as { error?: unknown } | null;
    if (response.status === 422 && typeof payload?.error === 'string') {
      throw new IntakePipelineError(payload.error);
    }
    throw new Error(`HTTP ${response.status}`);
  }

  let report: string | null = null;
  await consumeSSE(response, signal, {
    progress: (event) => {
      const text = pipelineProgressText(event);
      if (text) onProgress(text);
    },
    result: (event) => {
      const markdown = (event as { consolidatedReport?: unknown } | null)?.consolidatedReport;
      if (typeof markdown === 'string' && markdown.trim()) report = markdown;
    },
    error: (event) => {
      const detail = (event as { detail?: unknown } | null)?.detail;
      throw typeof detail === 'string' && detail ? new IntakePipelineError(detail) : new Error('server error');
    },
  });

  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  // Un stream que se cierra sin resultado no es un informe vacío: se cortó.
  if (report === null) throw new DOMException('Stream ended without a result', 'AbortError');
  return report;
}
