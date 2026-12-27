'use client';

// Preguntas sobre el informe terminado. Consulta `/api/chat` (SSE) con
// `useCase: 'financial-report'`, que amplía el contexto al informe completo y al
// balance original.
//
// Si la respuesta trae `<<<PATCH_REPORT>>>…<<<END_PATCH>>>`, se ofrece aplicar
// esa versión al informe con `onPatchReport`.

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { CaretDownIcon, CaretUpIcon } from '@/components/ui/icons';
import { Button } from '@/components/ui/Button';
import { AvisoIA } from '@/components/privacy/AvisoIA';
import { consumeSSE } from '@/lib/sse/consume';
import { Answer, CitedNorms, Composer, Question, Turn, Working } from './chat/Conversation';
import { DOCUMENT_MAX_CHARS } from '@/lib/validation/schemas';
import type { FinancialReport, CompanyInfo } from '@/lib/agents/financial/types';
import type { ReportIterationTurn } from './types';

// ─── Props ─────────────────────────────────────────────────────────────────

export interface ReportFollowUpChatProps {
  report: FinancialReport;
  rawData: string;
  company: CompanyInfo;
  language: 'es' | 'en';
  /** Turnos persistidos (si el WorkspaceContext los hidrata desde storage). */
  initialTurns?: ReportIterationTurn[];
  /**
   * Notifica al padre cuando los turnos cambian (persist). El padre decide si
   * persistirlos via `WorkspaceContext.updateReportTurns`.
   */
  onTurnsChange?: (turns: ReportIterationTurn[]) => void;
  /** Handler para aplicar el parche propuesto por el agente al reporte. */
  onPatchReport?: (newConsolidatedMarkdown: string) => void;
  /** ID estable del reporte/conversacion. Si no se pasa, se genera uno local. */
  conversationId?: string;
}

// ─── Constantes i18n (es/en) ───────────────────────────────────────────────

const COPY = {
  es: {
    title: 'Preguntar sobre este informe',
    inputPlaceholder: 'Escriba su pregunta sobre el informe',
    shortcut: 'Ctrl + Enter para enviar.',
    send: 'Enviar pregunta',
    examples: 'Preguntas de ejemplo',
    applyPatch: 'Aplicar al informe',
    patchApplied: 'El cambio ya está en el informe.',
    detectedPatch: 'La respuesta propone una versión corregida del informe.',
    genericError: 'No se pudo completar la respuesta. Intente de nuevo.',
    streaming: 'Revisando el informe y el balance',
  },
  en: {
    title: 'Ask about this report',
    inputPlaceholder: 'Type your question about the report',
    shortcut: 'Ctrl + Enter to send.',
    send: 'Send question',
    examples: 'Example questions',
    applyPatch: 'Apply to the report',
    patchApplied: 'The change is already in the report.',
    detectedPatch: 'The answer proposes a corrected version of the report.',
    genericError: 'The answer could not be completed. Try again.',
    streaming: 'Reviewing the report and the trial balance',
  },
} as const;

const EXAMPLES = {
  es: [
    'Valide que el activo sea igual al pasivo más el patrimonio y corrija si no cuadra',
    'Compare el patrimonio con el balance de prueba y proponga la corrección',
    'Verifique cada total contra las cuentas del balance original',
  ],
  en: [
    'Validate Assets = Liabilities + Equity and fix if off-balance',
    'Review equity vs trial balance and propose correction',
    'Verify each total against the original trial balance accounts',
  ],
} as const;

// ─── Utils ──────────────────────────────────────────────────────────────────

function newId(): string {
  try {
    if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
      return window.crypto.randomUUID();
    }
  } catch {
    /* fallback */
  }
  return `turn-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Arma el bloque de contexto que se envia a `/api/chat` como `documentContext`.
 *
 * Refactor T1+T5: usamos el limite unificado `DOCUMENT_MAX_CHARS`. Antes se
 * truncaba el `rawData` a 40 KB localmente, dejando fuera medio balance
 * comparativo. Ahora dejamos pasar el balance completo y, si por algun
 * motivo viene mas grande que el limite global, truncamos visiblemente
 * (logging + flag) para que el truncado deje de ser silencioso.
 */
function composeContext(report: FinancialReport, rawData: string, company: CompanyInfo): string {
  const truncated = rawData.length > DOCUMENT_MAX_CHARS;
  const truncatedRaw = truncated ? rawData.slice(0, DOCUMENT_MAX_CHARS) : rawData;
  if (truncated) {
    console.warn(
      `[ReportFollowUpChat] rawData truncado de ${rawData.length} a ${DOCUMENT_MAX_CHARS} chars (DOCUMENT_MAX_CHARS).`,
    );
  }
  return [
    'REPORTE FINANCIERO ACTUAL (Markdown completo):',
    report.consolidatedReport,
    '',
    '---',
    'BALANCE DE PRUEBA ORIGINAL (texto extraído del XLSX/CSV):',
    truncatedRaw,
    truncated
      ? '\n[... rawData truncado por DOCUMENT_MAX_CHARS — pidele al usuario el segmento que falta si lo necesitas ...]'
      : '',
    '',
    '---',
    `EMPRESA: ${company.name} (NIT ${company.nit})`,
    `PERIODO: ${company.fiscalPeriod}`,
  ].join('\n');
}

/**
 * Busca el sentinel `<<<PATCH_REPORT>>>...<<<END_PATCH>>>` en el contenido.
 * Si lo encuentra, retorna el markdown parcheado y el mensaje visible (sin el bloque).
 */
function parsePatch(content: string): { visible: string; patch?: { newConsolidatedMarkdown: string; summary: string } } {
  const START = '<<<PATCH_REPORT>>>';
  const END = '<<<END_PATCH>>>';
  const startIdx = content.indexOf(START);
  const endIdx = content.indexOf(END);
  if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) {
    return { visible: content };
  }
  const newMd = content.slice(startIdx + START.length, endIdx).trim();
  const before = content.slice(0, startIdx).trim();
  const after = content.slice(endIdx + END.length).trim();
  const summary = [before, after].filter(Boolean).join('\n\n');
  return {
    visible: summary || 'Propuesta de actualización generada.',
    patch: { newConsolidatedMarkdown: newMd, summary },
  };
}

// ─── Componente ─────────────────────────────────────────────────────────────

export function ReportFollowUpChat({
  report,
  rawData,
  company,
  language,
  initialTurns,
  onTurnsChange,
  onPatchReport,
  conversationId: conversationIdProp,
}: ReportFollowUpChatProps) {
  const copy = COPY[language];

  const [expanded, setExpanded] = useState(false);
  const [turns, setTurns] = useState<ReportIterationTurn[]>(() => initialTurns ?? []);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const panelId = useId();
  const transcriptRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // ID estable del reporte: prop > localId. Solo se genera una vez por mount.
  const [fallbackId] = useState(() => conversationIdProp ?? `report-${Date.now()}`);
  const conversationId = conversationIdProp ?? fallbackId;

  // Notificar cambios al padre solo si efectivamente cambio la lista.
  // (evita loops si el padre pasa `initialTurns` como mismo array).
  const lastNotifiedRef = useRef<ReportIterationTurn[] | null>(null);
  useEffect(() => {
    if (!onTurnsChange) return;
    if (lastNotifiedRef.current === turns) return;
    lastNotifiedRef.current = turns;
    onTurnsChange(turns);
  }, [turns, onTurnsChange]);

  // Auto-scroll al final al agregar contenido. No interfiere con scroll manual
  // porque solo corre cuando cambia la longitud del transcript.
  const lastTurnLen = turns.length;
  const lastStreamingContent = turns[turns.length - 1]?.content ?? '';
  useEffect(() => {
    const el = transcriptRef.current;
    if (!el || !expanded) return;
    el.scrollTop = el.scrollHeight;
  }, [lastTurnLen, lastStreamingContent, expanded]);

  // Cleanup del fetch en curso al desmontar.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const documentContext = useMemo(
    () => composeContext(report, rawData, company),
    [report, rawData, company],
  );

  // ─── Envio ───────────────────────────────────────────────────────────────
  const handleSend = useCallback(async () => {
    const prompt = input.trim();
    if (!prompt || isStreaming) return;

    const userTurn: ReportIterationTurn = {
      id: newId(),
      role: 'user',
      content: prompt,
      timestamp: new Date().toISOString(),
    };
    const assistantTurn: ReportIterationTurn = {
      id: newId(),
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      streaming: true,
    };

    // Snapshot del historial ANTES de agregar los turnos nuevos — lo usamos
    // para construir el payload a `/api/chat`.
    const priorTurns = turns;
    setTurns((prev) => [...prev, userTurn, assistantTurn]);
    setInput('');
    setError(null);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const payload = {
        messages: [
          ...priorTurns.map((t) => ({ role: t.role, content: t.content })),
          { role: 'user' as const, content: prompt },
        ],
        language,
        useCase: 'financial-report',
        documentContext,
        conversationId,
        streaming: true,
      };

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Stream': 'true',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      let streamedContent = '';
      let finalResult: { content?: string } | null = null;

      const contentType = response.headers.get('Content-Type') || '';
      if (contentType.includes('text/event-stream') && response.body) {
        await consumeSSE(response, controller.signal, {
          content: (raw) => {
            const delta = (raw as { delta?: string })?.delta ?? '';
            if (!delta) return;
            streamedContent += delta;
            setTurns((prev) =>
              prev.map((t) =>
                t.id === assistantTurn.id ? { ...t, content: streamedContent } : t,
              ),
            );
          },
          progress: () => {
            // Por ahora no renderizamos progreso granular en este panel.
            // El usuario ve el indicador "streaming" en la burbuja.
          },
          result: (raw) => {
            finalResult = raw as { content?: string };
          },
          error: (raw) => {
            const err = (raw as { error?: string })?.error;
            throw new Error(err || copy.genericError);
          },
        });
      } else {
        const data = (await response.json()) as { content?: string };
        finalResult = data;
        streamedContent = data.content ?? '';
      }

      const rawFinal = finalResult?.content ?? streamedContent;
      if (!rawFinal) {
        throw new Error(copy.genericError);
      }

      // Detectar sentinel de parche.
      const { visible, patch } = parsePatch(rawFinal);

      setTurns((prev) =>
        prev.map((t) =>
          t.id === assistantTurn.id
            ? {
                ...t,
                content: visible,
                streaming: false,
                patch: patch,
              }
            : t,
        ),
      );
    } catch (err) {
      const name = (err as Error | undefined)?.name;
      if (name === 'AbortError') {
        // Usuario abandono / unmount — limpiar el turno vacio.
        setTurns((prev) => prev.filter((t) => t.id !== assistantTurn.id));
        return;
      }
      const msg = err instanceof Error ? err.message : copy.genericError;
      setError(msg);
      setTurns((prev) =>
        prev.map((t) =>
          t.id === assistantTurn.id
            ? { ...t, content: msg, streaming: false }
            : t,
        ),
      );
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  }, [input, isStreaming, turns, language, documentContext, conversationId, copy.genericError]);

  // ─── Keyboard shortcuts ─────────────────────────────────────────────────
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend],
  );

  const handleChipClick = useCallback((chip: string) => {
    setInput(chip);
    // Foco al textarea para permitir editar antes de enviar.
    textareaRef.current?.focus();
  }, []);

  const handleApplyPatch = useCallback(
    (turnId: string, newMd: string) => {
      if (!onPatchReport) return;
      onPatchReport(newMd);
      setTurns((prev) =>
        prev.map((t) => (t.id === turnId ? { ...t, applied: true } : t)),
      );
    },
    [onPatchReport],
  );

  return (
    <section className="border-t border-n-200">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        aria-controls={panelId}
        className="flex min-h-12 w-full items-center justify-between gap-4 text-left text-n-1000 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500"
      >
        <span className="font-heading text-lg">{copy.title}</span>
        {expanded ? <CaretUpIcon size={18} /> : <CaretDownIcon size={18} />}
      </button>

      {expanded && (
        <div id={panelId} className="max-w-[var(--chat-reading-width)] pb-6">
          <div
            ref={transcriptRef}
            data-lenis-prevent
            aria-live="polite"
            className="styled-scrollbar max-h-[60vh] overflow-y-auto"
          >
            {turns.length === 0 && (
              <section>
                <h3 className="text-sm text-n-700">{copy.examples}</h3>
                <ul className="mb-4 mt-1 border-t border-n-200">
                  {EXAMPLES[language].map((example) => (
                    <li key={example} className="border-b border-n-200">
                      <button
                        type="button"
                        onClick={() => handleChipClick(example)}
                        className="min-h-10 w-full py-2 text-left text-sm text-n-800 hover:bg-n-50 hover:text-n-1000 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gold-500"
                      >
                        {example}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {turns.map((turn) => {
              // El error se muestra una sola vez, en su aviso.
              if (turn.role === 'assistant' && error && turn.content === error) return null;
              return (
                <Turn key={turn.id} from={turn.role} language={language} className="py-4">
                  {turn.role === 'user' ? (
                    <Question>{turn.content}</Question>
                  ) : (
                    <>
                      <Answer>{turn.content}</Answer>
                      {turn.streaming && !turn.content && <Working>{copy.streaming}</Working>}
                      {!turn.streaming && <CitedNorms text={turn.content} language={language} />}
                      {turn.patch && onPatchReport && !turn.applied && (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 bg-notice px-4 py-3 text-sm">
                          <p>{copy.detectedPatch}</p>
                          <Button
                            size="sm"
                            onClick={() =>
                              handleApplyPatch(turn.id, turn.patch!.newConsolidatedMarkdown)
                            }
                          >
                            {copy.applyPatch}
                          </Button>
                        </div>
                      )}
                      {turn.applied && <p className="mt-3 text-sm text-n-700">{copy.patchApplied}</p>}
                    </>
                  )}
                </Turn>
              );
            })}
          </div>

          {error && (
            <p
              role="alert"
              className="mb-4 whitespace-pre-wrap break-words bg-notice px-4 py-3 text-sm text-n-1000"
            >
              {error}
            </p>
          )}

          <Composer
            textareaRef={textareaRef}
            rows={2}
            value={input}
            onValueChange={setInput}
            onKeyDown={handleKeyDown}
            onSubmit={handleSend}
            busy={isStreaming}
            sendLabel={copy.send}
            placeholder={copy.inputPlaceholder}
            aria-label={copy.inputPlaceholder}
            tools={<span className="px-2 text-xs text-n-600">{copy.shortcut}</span>}
          />
          <AvisoIA idioma={language} />
        </div>
      )}
    </section>
  );
}

export default ReportFollowUpChat;
