'use client';

// Revisión del balance: conversación que aparece dentro del informe cuando las
// cifras no cuadran. Propone ajustes que la persona aplica o rechaza y vuelve a
// validar. El libro de ajustes vive en el cliente (useRepairChat) y se reenvía
// al servidor en cada turno.

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { XIcon } from '@/components/ui/icons';
import { Button } from '@/components/ui/Button';
import { AvisoIA } from '@/components/privacy/AvisoIA';
import { Answer, Composer, IconButton, Question, Turn, Working } from '../chat/Conversation';
import { useRepairChat, type RepairToolInvocation } from './useRepairChat';
import { AdjustmentCard } from './AdjustmentCard';
import { ValidationStatusStrip } from './ValidationStatusStrip';
import type {
  Adjustment,
  ProvisionalFlag,
  RepairContext,
  RepairLanguage,
} from '@/lib/agents/repair/types';

// ─── Props ──────────────────────────────────────────────────────────────────

export interface RepairChatProps {
  context: RepairContext;
  /** Host re-dispara el pipeline con `{ provisional: { active: true, reason } }`. */
  onMarkProvisional: (reason: string) => void;
  /** Phase 2: host re-dispara el pipeline con `{ adjustments: [...] }` (solo
   *  los `applied`). El componente cierra el chat al disparar. */
  onRegenerateWithAdjustments?: (adjustments: Adjustment[]) => void;
  onClose: () => void;
  language: RepairLanguage;
  /**
   * Si se provee, se envía automáticamente como primer turno del usuario al
   * montar. Útil para "Continuar de todas formas" — el host pre-llena la
   * intención y deja que el agente confirme y dispare `mark_provisional`.
   */
  initialUserMessage?: string;
  /**
   * Phase 3 P1 fix #4: el host es la autoridad del provisional flag. Si el
   * usuario marcó "BORRADOR" desde el flujo del pipeline, lo pasa aquí para
   * que el autosave del hook persista la intención (DB → reload preserva).
   */
  provisional?: ProvisionalFlag | null;
  /**
   * Ajustes que la corrida vigente ya aplicó (confirmados en una sesión
   * anterior del Doctor). La sesión arranca con ellos en su ledger (I5-9):
   * el Doctor revalida sobre el mismo balance que procesó /niif y la
   * regeneración no los pierde.
   */
  confirmedAdjustments?: Adjustment[] | null;
}

// ─── i18n ───────────────────────────────────────────────────────────────────

const COPY = {
  es: {
    title: 'Revisión del balance',
    subtitle: 'Pregunte por una cuenta o por el descuadre. Su archivo no se modifica.',
    close: 'Cerrar la revisión',
    placeholder: 'Escriba una pregunta o una instrucción',
    send: 'Enviar',
    abort: 'Cancelar',
    thinking: 'Revisando el balance',
    empty:
      'Pregunte por una cuenta específica, por ejemplo «revise la cuenta 1120», o pida que le explique el descuadre.',
    provisionalTitle: 'Confirme si quiere un borrador',
    provisionalBody: 'El informe se marcará como borrador por esta razón:',
    provisionalConfirm: 'Confirmar y generar borrador',
    cancel: 'Cancelar',
    adjustments: 'Ajustes',
    adjustmentTitle: 'Confirme el ajuste',
    adjustmentBody: (what: string) => `Se aplicará el ajuste ${what} y se volverá a validar.`,
    apply: 'Aplicar ajuste',
    reject: 'Rechazar',
    regenerateTitle: 'El balance cuadra con sus ajustes',
    regenerateBody: 'Puede generar de nuevo el informe completo con los ajustes que confirmó.',
    regenerate: 'Generar el informe con estos ajustes',
    toolError: 'No se pudo consultar un dato del balance:',
    toolErrorNext: 'Repita la pregunta o indique la cuenta con su código.',
    dismiss: 'Cerrar aviso',
    lookedUp: 'Consultó la cuenta',
    notFound: 'no está en el balance',
    proposedDraft: 'Propuso marcar el informe como borrador:',
    proposedAdjustment: 'Propuso un ajuste en la cuenta',
    appliedAdjustment: 'Pidió aplicar un ajuste',
    rechecked: 'Validó de nuevo el balance',
  },
  en: {
    title: 'Trial balance review',
    subtitle: 'Ask about an account or the difference. Your file is not changed.',
    close: 'Close the review',
    placeholder: 'Type a question or an instruction',
    send: 'Send',
    abort: 'Cancel',
    thinking: 'Reviewing the trial balance',
    empty:
      'Ask about a specific account, for example “check account 1120”, or ask for an explanation of the difference.',
    provisionalTitle: 'Confirm whether you want a draft',
    provisionalBody: 'The report will be marked as a draft for this reason:',
    provisionalConfirm: 'Confirm and generate draft',
    cancel: 'Cancel',
    adjustments: 'Adjustments',
    adjustmentTitle: 'Confirm the adjustment',
    adjustmentBody: (what: string) => `Adjustment ${what} will be applied and validated again.`,
    apply: 'Apply adjustment',
    reject: 'Reject',
    regenerateTitle: 'The trial balance balances with your adjustments',
    regenerateBody: 'You can generate the full report again with the adjustments you confirmed.',
    regenerate: 'Generate the report with these adjustments',
    toolError: 'A figure in the trial balance could not be looked up:',
    toolErrorNext: 'Ask again or give the account code.',
    dismiss: 'Dismiss',
    lookedUp: 'Looked up account',
    notFound: 'is not in the trial balance',
    proposedDraft: 'Proposed marking the report as a draft:',
    proposedAdjustment: 'Proposed an adjustment to account',
    appliedAdjustment: 'Asked to apply an adjustment',
    rechecked: 'Validated the trial balance again',
  },
} as const;

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Lo que se consultó en el balance, dicho en una frase. */
function describeToolCall(tc: RepairToolInvocation, language: RepairLanguage): string {
  const copy = COPY[language];
  const locale = language === 'en' ? 'en-US' : 'es-CO';
  const args = (tc.args ?? {}) as {
    code?: string;
    reason?: string;
    accountCode?: string;
    amount?: number;
  };
  switch (tc.name) {
    case 'read_account': {
      const result = tc.result as
        | { found?: boolean; account?: { name?: string; balance?: number } }
        | undefined;
      const base = `${copy.lookedUp} ${args.code ?? ''}`.trim();
      if (!result) return base;
      if (!result.found) return `${base}: ${copy.notFound}`;
      const { name = '', balance } = result.account ?? {};
      const amount = typeof balance === 'number' ? ` $${balance.toLocaleString(locale)}` : '';
      return `${base}: ${name}${amount}`;
    }
    case 'mark_provisional':
      return `${copy.proposedDraft} ${args.reason ?? ''}`.trim();
    case 'propose_adjustment': {
      const { amount } = args;
      const signed =
        typeof amount === 'number'
          ? `: ${amount > 0 ? '+' : '-'}$${Math.abs(amount).toLocaleString(locale)}`
          : '';
      return `${copy.proposedAdjustment} ${args.accountCode ?? ''}${signed}`;
    }
    case 'apply_adjustment':
      return copy.appliedAdjustment;
    case 'recheck_validation':
      return copy.rechecked;
    default:
      return tc.name;
  }
}

// ─── Componente ─────────────────────────────────────────────────────────────

export function RepairChat({
  context,
  onMarkProvisional,
  onRegenerateWithAdjustments,
  onClose,
  language,
  initialUserMessage,
  provisional,
  confirmedAdjustments,
}: RepairChatProps) {
  const copy = COPY[language];
  const regionId = useId();

  // Phase 3 P1 fix #4: el provisional flag fluye host → hook. Mergeamos con el
  // context base manteniendo identidad estable mientras `context` y `provisional`
  // no cambien — evita re-disparar la hidratación del hook por identidad.
  const enhancedContext = useMemo<RepairContext>(
    () => ({ ...context, provisional: provisional ?? null }),
    [context, provisional],
  );

  const {
    // Phase 1
    messages,
    pendingAssistant,
    toolCalls,
    isLoading,
    error,
    pendingProvisionalReason,
    sendMessage,
    abort,
    resetError,
    consumeProvisional,
    // Phase 2
    adjustments,
    pendingAdjustmentId,
    validationStatus,
    confirmAdjustment,
    rejectAdjustment,
    consumeAdjustmentConfirmation,
    // Phase 3 hardening
    toolError,
    clearToolError,
    autosaveError,
    clearAutosaveError,
  } = useRepairChat(enhancedContext, { confirmedAdjustments });

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState('');

  // Focus inicial en la textarea al montar el chat.
  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  // Auto-envío del mensaje inicial (caso "Continuar de todas formas"). Guard
  // con ref para que no se reenvíe si las props cambian de identidad.
  const initialSentRef = useRef(false);
  useEffect(() => {
    if (initialSentRef.current) return;
    const seed = initialUserMessage?.trim();
    if (!seed) return;
    initialSentRef.current = true;
    void sendMessage(seed);
  }, [initialUserMessage, sendMessage]);

  // Auto-scroll al fondo cuando llegan tokens nuevos o cambia el historial.
  useEffect(() => {
    const el = transcriptRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, pendingAssistant, toolCalls, adjustments]);

  const handleSend = useCallback(async () => {
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    setInput('');
    await sendMessage(trimmed);
  }, [input, isLoading, sendMessage]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      // Enter envía, Shift+Enter inserta salto. IME composing safety: si el
      // usuario está en mitad de un IME, dejamos pasar.
      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
        e.preventDefault();
        void handleSend();
      }
    },
    [handleSend],
  );

  const handleConfirmProvisional = useCallback(() => {
    const reason = consumeProvisional();
    if (reason) {
      onMarkProvisional(reason);
      onClose();
    }
  }, [consumeProvisional, onMarkProvisional, onClose]);

  const handleCancelProvisional = useCallback(() => {
    consumeProvisional();
  }, [consumeProvisional]);

  // Phase 2 handlers ────────────────────────────────────────────────────────

  const handlePendingAdjConfirm = useCallback(() => {
    if (!pendingAdjustmentId) return;
    confirmAdjustment(pendingAdjustmentId);
    consumeAdjustmentConfirmation();
  }, [pendingAdjustmentId, confirmAdjustment, consumeAdjustmentConfirmation]);

  const handlePendingAdjReject = useCallback(() => {
    if (!pendingAdjustmentId) return;
    rejectAdjustment(pendingAdjustmentId);
    consumeAdjustmentConfirmation();
  }, [pendingAdjustmentId, rejectAdjustment, consumeAdjustmentConfirmation]);

  const handleRegenerate = useCallback(() => {
    if (!onRegenerateWithAdjustments) return;
    const applied = adjustments.filter((a) => a.status === 'applied');
    if (applied.length === 0) return;
    onRegenerateWithAdjustments(applied);
    onClose();
  }, [onRegenerateWithAdjustments, adjustments, onClose]);

  // Sort adjustments: proposed → applied → rejected. Memo para no re-ordenar
  // en cada render — el array cambia identity solo cuando muta.
  const sortedAdjustments = useMemo(() => {
    const order = { proposed: 0, applied: 1, rejected: 2 } as const;
    return [...adjustments].sort(
      (a, b) => order[a.status] - order[b.status],
    );
  }, [adjustments]);

  // CTA Regenerar: visible solo si validación pasa, hay applied y el host
  // proveyó el callback. Derived state — no useEffect.
  const hasAppliedAdjustments = adjustments.some((a) => a.status === 'applied');
  const canRegenerate =
    validationStatus?.ok === true &&
    hasAppliedAdjustments &&
    typeof onRegenerateWithAdjustments === 'function';

  // Si tanto pendingAdjustmentId como pendingProvisionalReason están activos,
  // priorizamos el adjustment (caso raro pero documentado en el spec).
  const showProvisionalPanel =
    pendingProvisionalReason !== null && pendingAdjustmentId === null;

  const pendingAdjustment = adjustments.find((a) => a.id === pendingAdjustmentId);

  return (
    <section
      role="region"
      aria-label={copy.title}
      aria-describedby={regionId}
      className="border border-n-200 bg-n-0"
    >
      <header className="flex items-start gap-3 border-b border-n-200 py-3 pl-5 pr-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-heading text-lg text-n-1000">{copy.title}</h3>
          <p id={regionId} className="text-sm text-n-700">
            {copy.subtitle}
          </p>
        </div>
        <IconButton label={copy.close} onClick={onClose}>
          <XIcon size={18} />
        </IconButton>
      </header>

      {toolError && (
        <Notice role="status" onDismiss={clearToolError} dismissLabel={copy.dismiss}>
          {copy.toolError} {toolError.message} {copy.toolErrorNext}
        </Notice>
      )}

      <div
        ref={transcriptRef}
        data-lenis-prevent
        aria-live="polite"
        aria-busy={isLoading}
        className="styled-scrollbar max-h-[480px] overflow-y-auto px-5"
      >
        {messages.length === 0 && !pendingAssistant && (
          <p className="py-4 text-sm text-n-700">{copy.empty}</p>
        )}

        {messages.map((msg, idx) => (
          <Turn key={`${msg.role}-${idx}`} from={msg.role} language={language} className="py-4">
            {msg.role === 'user' ? (
              <Question className="text-sm">{msg.content}</Question>
            ) : (
              <Answer className="text-sm">{msg.content}</Answer>
            )}
          </Turn>
        ))}
        {pendingAssistant && (
          <Turn from="assistant" language={language} className="py-4">
            <Answer className="text-sm">{pendingAssistant}</Answer>
          </Turn>
        )}

        {toolCalls.length > 0 && (
          <ul className="space-y-1 py-3 text-sm text-n-700">
            {toolCalls.map((tc) => (
              <li key={tc.id} className="break-words">
                {describeToolCall(tc, language)}
              </li>
            ))}
          </ul>
        )}

        {isLoading && !pendingAssistant && <Working className="py-4">{copy.thinking}</Working>}

        {sortedAdjustments.length > 0 && (
          <section className="py-4">
            <h4 className="text-sm font-medium text-n-1000">{copy.adjustments}</h4>
            <div className="mt-2 border-t border-n-200">
              {sortedAdjustments.map((adj) => (
                <AdjustmentCard
                  key={adj.id}
                  adjustment={adj}
                  onConfirm={adj.status === 'proposed' ? confirmAdjustment : undefined}
                  onReject={adj.status === 'proposed' ? rejectAdjustment : undefined}
                  disabled={isLoading}
                  language={language}
                />
              ))}
            </div>
          </section>
        )}
      </div>

      {validationStatus && <ValidationStatusStrip status={validationStatus} language={language} />}

      {canRegenerate && (
        <Confirm title={copy.regenerateTitle} body={copy.regenerateBody}>
          <Button onClick={handleRegenerate}>{copy.regenerate}</Button>
        </Confirm>
      )}

      {pendingAdjustmentId !== null && (
        <Confirm
          title={copy.adjustmentTitle}
          body={copy.adjustmentBody(
            pendingAdjustment
              ? `${pendingAdjustment.accountCode} ${pendingAdjustment.accountName}`
              : pendingAdjustmentId.slice(0, 6),
          )}
        >
          <Button onClick={handlePendingAdjConfirm}>{copy.apply}</Button>
          <Button variant="secondary" onClick={handlePendingAdjReject}>
            {copy.reject}
          </Button>
        </Confirm>
      )}

      {showProvisionalPanel && (
        <Confirm
          title={copy.provisionalTitle}
          body={`${copy.provisionalBody} ${pendingProvisionalReason}`}
        >
          <Button onClick={handleConfirmProvisional}>{copy.provisionalConfirm}</Button>
          <Button variant="secondary" onClick={handleCancelProvisional}>
            {copy.cancel}
          </Button>
        </Confirm>
      )}

      <div className="border-t border-n-200 px-5 py-4">
        <Composer
          textareaRef={textareaRef}
          rows={2}
          value={input}
          onValueChange={setInput}
          onKeyDown={handleKeyDown}
          onSubmit={() => void handleSend()}
          onStop={abort}
          busy={isLoading}
          sendLabel={copy.send}
          stopLabel={copy.abort}
          placeholder={copy.placeholder}
          aria-label={copy.placeholder}
        />
        {error && (
          <Notice role="alert" onDismiss={resetError} dismissLabel={copy.dismiss}>
            {error}
          </Notice>
        )}
        {/* Los ajustes siguen en pantalla: sólo falló el guardado automático. */}
        {autosaveError && (
          <Notice role="status" onDismiss={clearAutosaveError} dismissLabel={copy.dismiss}>
            {autosaveError}
          </Notice>
        )}
        <AvisoIA idioma={language} />
      </div>
    </section>
  );
}

function Notice({
  role,
  onDismiss,
  dismissLabel,
  children,
}: {
  role: 'alert' | 'status';
  onDismiss: () => void;
  dismissLabel: string;
  children: ReactNode;
}) {
  return (
    <div role={role} className="mt-2 flex items-start gap-2 bg-notice py-1 pl-5 pr-2 text-sm text-n-1000">
      <p className="flex-1 whitespace-pre-wrap break-words py-2">{children}</p>
      <IconButton label={dismissLabel} onClick={onDismiss}>
        <XIcon size={16} />
      </IconButton>
    </div>
  );
}

/** Pregunta que sólo la persona puede resolver, con sus dos salidas. */
function Confirm({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <div className="border-t border-n-200 bg-notice px-5 py-4">
      <h4 className="font-medium text-n-1000">{title}</h4>
      <p className="mt-1 text-sm text-n-1000">{body}</p>
      <div className="mt-3 flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export default RepairChat;
