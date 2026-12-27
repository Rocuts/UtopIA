'use client';

/**
 * Asistente general, global en /workspace/*. Panel a la derecha que se abre sólo
 * cuando se pide (menú, tecla `C` o una pregunta sembrada desde otra pantalla):
 * el espacio es de las cifras, no del chat. Sigue montado cerrado, así que una
 * respuesta en curso no se corta. En pantallas angostas se superpone.
 *
 * La conversación se guarda en localStorage con la misma llave que
 * `ChatWorkspace`, que es la vista completa de un caso.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { PaperclipIcon, XIcon } from '@/components/ui/icons';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import {
  generateConversationId,
  listConversations,
  loadConversation,
  saveConversation,
  inferTitle,
  type Conversation,
  type ConversationMessage,
} from '@/lib/storage/conversation-history';
import { cn } from '@/lib/utils';
import { consumeSSE } from '@/lib/sse/consume';
import { resolveFinalAnswer, uploadErrorText } from '@/components/workspace/chat/utils';
import type { SuggestedRoute } from '@/lib/agents/types';
import { uploadDocument } from '@/lib/upload/blob-client';
import { Answer, CitedNorms, Composer, IconButton, Question, Turn, Working } from './chat/Conversation';

// ─── Constants ───────────────────────────────────────────────────────────────

const ACTIVE_CONV_STORAGE_KEY = 'utopia.chatSidebar.activeConvId';

// ─── Types ───────────────────────────────────────────────────────────────────

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  error?: boolean;
  /** Chip de navegación sugerido (Ola 1B). Efímero — no se persiste. */
  suggestedRoute?: SuggestedRoute | null;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function generateId(): string {
  try {
    if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
      return window.crypto.randomUUID();
    }
  } catch { /* fallback */ }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function toConvMessages(msgs: ChatMessage[]): ConversationMessage[] {
  return msgs.map((m) => ({ id: m.id, role: m.role, content: m.content }));
}

function fromConvMessages(msgs: ConversationMessage[]): ChatMessage[] {
  return msgs
    .filter((m) => m && typeof m.content === 'string' && (m.role === 'user' || m.role === 'assistant'))
    .map((m) => ({
      id: m.id || generateId(),
      role: m.role as 'user' | 'assistant',
      content: m.content,
      timestamp: '',
    }));
}

// ─── Date grouping for history ───────────────────────────────────────────────
// Groups conversations into buckets by their updatedAt timestamp so the
// history panel reads like modern chat apps (Hoy / Ayer / Esta semana / etc).

type DateBucket = 'today' | 'yesterday' | 'thisWeek' | 'thisMonth' | 'older';

interface GroupedConversations {
  bucket: DateBucket;
  label: string;
  items: Conversation[];
}

function bucketForDate(iso: string, now: Date): DateBucket {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'older';
  const diffMs = now.getTime() - d.getTime();
  const day = 86400000;
  const startOfToday = new Date(now); startOfToday.setHours(0, 0, 0, 0);
  const startOfYesterday = new Date(startOfToday.getTime() - day);
  if (d >= startOfToday) return 'today';
  if (d >= startOfYesterday) return 'yesterday';
  if (diffMs < 7 * day) return 'thisWeek';
  if (diffMs < 30 * day) return 'thisMonth';
  return 'older';
}

function groupConversationsByDate(
  convos: Conversation[],
  language: 'es' | 'en',
): GroupedConversations[] {
  const now = new Date();
  const labels: Record<DateBucket, Record<'es' | 'en', string>> = {
    today:     { es: 'Hoy',          en: 'Today' },
    yesterday: { es: 'Ayer',         en: 'Yesterday' },
    thisWeek:  { es: 'Esta semana',  en: 'This week' },
    thisMonth: { es: 'Este mes',     en: 'This month' },
    older:     { es: 'Anterior',     en: 'Older' },
  };
  const order: DateBucket[] = ['today', 'yesterday', 'thisWeek', 'thisMonth', 'older'];
  const groups = new Map<DateBucket, Conversation[]>();
  for (const c of convos) {
    const b = bucketForDate(c.updatedAt || c.createdAt, now);
    const arr = groups.get(b);
    if (arr) arr.push(c); else groups.set(b, [c]);
  }
  const result: GroupedConversations[] = [];
  for (const b of order) {
    const items = groups.get(b);
    if (items && items.length > 0) {
      result.push({ bucket: b, label: labels[b][language], items });
    }
  }
  return result;
}

function initialWelcome(language: 'es' | 'en'): ChatMessage {
  return {
    id: 'welcome',
    role: 'assistant',
    content:
      language === 'es'
        ? 'Escriba su consulta sobre contabilidad, impuestos, NIIF o finanzas. También puede adjuntar un documento y preguntar por su contenido.'
        : 'Write your question about accounting, taxes, IFRS or finance. You can also attach a document and ask about its contents.',
    timestamp: new Date().toISOString(),
  };
}

// ─── Subcomponents ───────────────────────────────────────────────────────────

function HistoryPanel({
  conversations,
  activeId,
  onSelect,
  searchQuery,
  onSearchChange,
  language,
}: {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  language: 'es' | 'en';
}) {
  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, searchQuery]);

  const groups = useMemo(
    () => groupConversationsByDate(filtered, language),
    [filtered, language],
  );

  const es = language === 'es';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-4 py-3">
        <label htmlFor="chat-history-search" className="text-sm text-n-700">
          {es ? 'Buscar por título' : 'Search by title'}
        </label>
        <input
          id="chat-history-search"
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          className="mt-1 h-10 w-full rounded-md border border-n-500 bg-n-0 px-3 text-sm text-n-1000 focus-visible:border-gold-500 focus-visible:outline-1 focus-visible:outline-gold-500"
        />
      </div>
      <div data-lenis-prevent className="styled-scrollbar min-h-0 flex-1 overflow-y-auto pb-4">
        {filtered.length === 0 ? (
          <p className="px-4 py-3 text-sm text-n-700">
            {searchQuery.trim()
              ? es ? 'Ninguna conversación tiene ese título.' : 'No conversation has that title.'
              : es ? 'Todavía no hay conversaciones guardadas en este navegador.' : 'There are no conversations saved in this browser yet.'}
          </p>
        ) : (
          groups.map((group) => (
            <section key={group.bucket} aria-label={group.label} className="mt-3">
              <h3 className="px-4 pb-1 text-xs text-n-600">{group.label}</h3>
              <ul className="border-t border-n-200">
                {group.items.map((c) => (
                  <li key={c.id} className="border-b border-n-200">
                    <button
                      type="button"
                      onClick={() => onSelect(c.id)}
                      aria-current={activeId === c.id ? 'true' : undefined}
                      className={cn(
                        'w-full px-4 py-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gold-500',
                        activeId === c.id ? 'bg-selected' : 'hover:bg-n-50',
                      )}
                    >
                      <span className="block truncate text-sm text-n-1000">
                        {c.title || (es ? 'Sin título' : 'Untitled')}
                      </span>
                      <span className="block text-xs text-n-700">
                        {c.messages.length === 1
                          ? es ? '1 mensaje' : '1 message'
                          : `${c.messages.length} ${es ? 'mensajes' : 'messages'}`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function Message({
  msg,
  language,
  streaming,
  currentPath,
  onNavigate,
}: {
  msg: ChatMessage;
  language: 'es' | 'en';
  streaming: boolean;
  currentPath: string;
  onNavigate: (href: string) => void;
}) {
  if (msg.role === 'user') {
    return (
      <Turn from="user" language={language} className="py-4">
        <Question className="text-sm">{msg.content}</Question>
      </Turn>
    );
  }
  if (!msg.content.trim()) return null;
  // Enlace a la pantalla que sirve para la consulta, salvo que ya esté en ella.
  const route = msg.suggestedRoute && msg.suggestedRoute.href !== currentPath ? msg.suggestedRoute : null;
  const goTo = route && `${language === 'es' ? 'Ir a' : 'Go to'} ${route.label}`;
  return (
    <Turn from="assistant" language={language} className="py-4">
      <div role={msg.error ? 'alert' : undefined} className={cn(msg.error && 'bg-notice px-3 py-2')}>
        <Answer className="text-sm">{msg.content}</Answer>
      </div>
      {!streaming && !msg.error && <CitedNorms text={msg.content} language={language} />}
      {route && goTo && (
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          onClick={() => onNavigate(route.href)}
          aria-label={goTo}
        >
          {goTo}
        </Button>
      )}
    </Turn>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────

export interface ChatSidebarProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ChatSidebar({ open, onOpenChange }: ChatSidebarProps) {
  const { language } = useLanguage();
  const workspace = useWorkspace();
  const pathname = usePathname();
  const router = useRouter();

  const resolvedUseCase = useMemo(() => {
    if (pathname?.startsWith('/workspace/escudo')) return 'dian-defense' as const;
    if (pathname?.startsWith('/workspace/valor')) return 'financial-intelligence' as const;
    if (pathname?.startsWith('/workspace/verdad')) return 'due-diligence' as const;
    if (pathname?.startsWith('/workspace/futuro')) return 'feasibility-study' as const;
    return 'general' as const;
  }, [pathname]);

  // Tecla `c`: abre o cierra el asistente (si no se está escribiendo)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (target?.isContentEditable) return;
      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        onOpenChange(!open);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  // ─── Tab state: 'chat' | 'history' ─────────────────────────────────────────
  const [tab, setTab] = useState<'chat' | 'history'>('chat');
  const [searchQuery, setSearchQuery] = useState('');

  // ─── Conversation state ────────────────────────────────────────────────────
  // Initial state DEBE ser idéntico en SSR y CSR para evitar hydration mismatch.
  // `useState` initializer corre tanto en server como en client (con `window`
  // definido en client) y retornar valores distintos rompe la hidratación.
  // Patrón correcto: empty/null inicial → poblar en useEffect (solo client).
  const [conversationId, setConversationId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  // Hydration: leer localStorage + generar IDs/welcome solo después de mount.
  useEffect(() => {
    let resolvedId = '';
    let resolvedMessages: ChatMessage[] = [];
    try {
      const saved = window.localStorage.getItem(ACTIVE_CONV_STORAGE_KEY);
      if (saved) {
        resolvedId = saved;
        const conv = loadConversation(saved);
        if (conv && Array.isArray(conv.messages) && conv.messages.length > 0) {
          resolvedMessages = fromConvMessages(conv.messages);
        }
      }
    } catch { /* noop */ }
    if (!resolvedId) resolvedId = generateConversationId();
    if (resolvedMessages.length === 0) resolvedMessages = [initialWelcome('es')];
    setConversationId(resolvedId);
    setMessages(resolvedMessages);
  }, []);

  // Persist active conversation id
  useEffect(() => {
    try {
      window.localStorage.setItem(ACTIVE_CONV_STORAGE_KEY, conversationId);
    } catch { /* noop */ }
  }, [conversationId]);

  // Refresh welcome message when language changes (only if still default)
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome') {
        return [initialWelcome(language)];
      }
      return prev;
    });
  }, [language]);

  // ─── Conversations list ────────────────────────────────────────────────────
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const conversationListVersion = workspace.conversationListVersion;
  useEffect(() => {
    setConversations(listConversations());
  }, [conversationListVersion, conversationId]);

  // ─── Streaming state ───────────────────────────────────────────────────────
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const userAbortedRef = useRef(false);
  // Espejo del estado `messages` para leer la lista fresca dentro de callbacks
  // async (sendMessage no lleva `messages` en sus deps). Permite computar el
  // snapshot a persistir SIN meter efectos dentro del updater de setMessages.
  const messagesRef = useRef<ChatMessage[]>(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Scroll
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
  }, []);

  useEffect(() => {
    if (open && tab === 'chat') scrollToBottom();
  }, [messages, open, tab, scrollToBottom]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 100)}px`;
  }, [input]);

  // Abort on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // ─── Seed bus: consume `pendingChatSeed` from area strips (E/F/G/H) ──────
  // Cuando una ventana de área envía un seed, lo colocamos en el input,
  // abrimos la sidebar (si estaba colapsada), activamos el tab chat, y
  // limpiamos el seed del contexto. Un solo consumer, cero buffering.
  const pendingChatSeed = workspace.pendingChatSeed;
  const setPendingChatSeed = workspace.setPendingChatSeed;
  useEffect(() => {
    if (!pendingChatSeed) return;
    setInput(pendingChatSeed);
    onOpenChange(true);
    setTab('chat');
    setPendingChatSeed(null);
    // Auto-focus textarea so el usuario solo necesita Enter para enviar
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        // Cursor al final — más friendly que seleccionar todo
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    });
  }, [pendingChatSeed, setPendingChatSeed, onOpenChange]);

  // ─── Context bus: consume `pendingChatContext` (Capa 5 — contexto fiscal) ──
  // Cuando El Escudo calcula el FiscalSnapshot, inyecta un bloque de contexto
  // fiscal. Si el input está vacío, lo colocamos ahí para que el usuario lo
  // use como base de su consulta. Si ya tiene texto, no lo pisamos.
  // Single-consumer — se limpia tras el primer consume.
  const pendingChatContext = workspace.pendingChatContext;
  const setPendingChatContext = workspace.setPendingChatContext;
  useEffect(() => {
    if (!pendingChatContext) return;
    // Solo inyectar si el input está vacío (no pisamos texto del usuario).
    setInput((prev) => (prev ? prev : pendingChatContext));
    setPendingChatContext(null);
  }, [pendingChatContext, setPendingChatContext]);

  // ─── Actions ───────────────────────────────────────────────────────────────
  const handleNewChat = useCallback(() => {
    // Cancel any in-flight stream
    abortRef.current?.abort();
    const newId = generateConversationId();
    setConversationId(newId);
    setMessages([initialWelcome(language)]);
    setInput('');
    setTab('chat');
    workspace.refreshConversationList();
  }, [language, workspace]);

  const handleSelectConversation = useCallback(
    (id: string) => {
      const conv = loadConversation(id);
      if (!conv) return;
      setConversationId(id);
      const loaded = fromConvMessages(conv.messages);
      setMessages(loaded.length > 0 ? loaded : [initialWelcome(language)]);
      setTab('chat');
    },
    [language],
  );

  const handleStop = useCallback(() => {
    userAbortedRef.current = true;
    abortRef.current?.abort();
  }, []);

  // ─── SSE send (condensed from ChatWorkspace.tsx) ───────────────────────────
  const sendMessage = useCallback(
    async (history: ChatMessage[]) => {
      setIsStreaming(true);
      const streamId = generateId();
      setStreamingId(streamId);
      setMessages((prev) => [
        ...prev,
        { id: streamId, role: 'assistant', content: '', timestamp: new Date().toISOString() },
      ]);

      let streamed = '';
      const controller = new AbortController();
      abortRef.current = controller;
      userAbortedRef.current = false;

      try {
        // Read connected ERP provider names from localStorage (provider names only — no credentials).
        // Credentials are resolved server-side from the encrypted erp_credentials table.
        let erpProviders: string[] = [];
        try {
          const raw = typeof window !== 'undefined' ? window.localStorage.getItem('utopia_erp_connections') : null;
          if (raw) {
            const decoded = JSON.parse(decodeURIComponent(atob(raw)));
            if (Array.isArray(decoded)) {
              erpProviders = decoded
                .map((c: unknown) => (typeof c === 'string' ? c : (c as { provider?: string })?.provider))
                .filter((p): p is string => typeof p === 'string' && p.length > 0);
            }
          }
        } catch { erpProviders = []; }

        const payload = {
          messages: history.map((m) => ({ id: m.id, role: m.role, content: m.content })),
          language,
          useCase: resolvedUseCase,
          ...(erpProviders.length > 0 ? { erpProviders } : {}),
        };

        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Stream': 'true' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const contentType = response.headers.get('Content-Type') || '';
        let finalData: { content?: string; suggestedRoute?: SuggestedRoute | null } | null = null;

        if (contentType.includes('text/event-stream') && response.body) {
          // Parser SSE compartido (`@/lib/sse/consume`). El parser inline previo
          // declaraba `currentEvent` DENTRO del bucle de lectura: cuando la linea
          // `event: content` caia al final de un chunk TCP y su `data:` llegaba en
          // el siguiente, el delta se procesaba con currentEvent === '' y se
          // descartaba en silencio — al usuario le faltaban trozos de texto (una
          // cifra, una fila de tabla) sin ningun indicio. `consumeSSE` mantiene el
          // estado entre chunks y respeta el framing por linea en blanco.
          await consumeSSE(response, controller.signal, {
            content: (event) => {
              const delta = (event as { delta?: unknown }).delta;
              if (typeof delta !== 'string' || !delta) return;
              streamed += delta;
              setMessages((prev) =>
                prev.map((m) => (m.id === streamId ? { ...m, content: streamed } : m)),
              );
            },
            result: (event) => {
              finalData = event as typeof finalData;
            },
            error: (event) => {
              throw new Error((event as { error?: string })?.error || 'Stream error');
            },
          });
        } else {
          finalData = await response.json();
        }

        // `consumeSSE` retorna sin lanzar cuando el usuario aborta: replicamos
        // aqui el camino de "Detener" para no persistir el parcial como final.
        if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');

        // Sin evento `result` el servidor nunca termino `orchestrate` (techo de
        // 300s o caida del proveedor): `resolveFinalAnswer` marca el parcial
        // como amputado en vez de persistirlo como respuesta terminada.
        const resolved = resolveFinalAnswer({ result: finalData, streamed, language });
        if (!resolved) throw new Error('No response data received');
        const finalContent = resolved.content;

        const routeSuggestion = finalData?.suggestedRoute ?? null;
        const updated = messagesRef.current.map((m) =>
          m.id === streamId ? { ...m, content: finalContent, suggestedRoute: routeSuggestion } : m,
        );
        setMessages(updated);
        messagesRef.current = updated;
        // Persist + refrescar la lista de conversaciones FUERA del updater de
        // setMessages. Llamar workspace.refreshConversationList() (setState de
        // otro componente) dentro del updater dispara "Cannot update a component
        // while rendering a different component".
        try {
          saveConversation({
            id: conversationId,
            title: inferTitle(updated.map((m) => ({ id: m.id, role: m.role, content: m.content }))),
            useCase: resolvedUseCase,
            messages: toConvMessages(updated),
            createdAt: updated[0]?.timestamp || new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            riskLevel: 'bajo',
          });
          workspace.refreshConversationList();
        } catch { /* ignore persist errors */ }
      } catch (err) {
        const aborted = userAbortedRef.current;
        if (aborted) {
          // User hit Stop — keep partial content
          setMessages((prev) =>
            prev.map((m) =>
              m.id === streamId ? { ...m, content: streamed || m.content } : m,
            ),
          );
        } else {
          const msg =
            language === 'es'
              ? 'No pude completar la consulta. Verifique su conexión e intente de nuevo.'
              : 'Could not complete the query. Check your connection and try again.';
          // Replace the in-flight placeholder with an error message
          setMessages((prev) =>
            prev.map((m) =>
              m.id === streamId
                ? { ...m, content: msg, error: true }
                : m,
            ),
          );
          // Log for debugging (not fatal)
          console.error('ChatSidebar SSE error:', err);
        }
      } finally {
        setIsStreaming(false);
        setStreamingId(null);
        abortRef.current = null;
        userAbortedRef.current = false;
      }
    },
    [conversationId, language, resolvedUseCase, workspace],
  );

  const handleSubmit = useCallback(
    () => {
      const trimmed = input.trim();
      if (!trimmed || isStreaming) return;
      const userMsg: ChatMessage = {
        id: generateId(),
        role: 'user',
        content: trimmed,
        timestamp: new Date().toISOString(),
      };
      const updated = [...messages, userMsg];
      setMessages(updated);
      setInput('');
      void sendMessage(updated);
    },
    [input, isStreaming, messages, sendMessage],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSubmit();
      }
    },
    [handleSubmit],
  );

  // File upload — reuses /api/upload and injects document as assistant notice.
  // Kept minimal here; heavy OCR/analysis stays in ChatWorkspace for case-specific flows.
  const [isUploading, setIsUploading] = useState(false);
  const handleFileSelect = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setIsUploading(true);
      try {
        await uploadDocument(file, file.name);
        setMessages((prev) => [
          ...prev,
          {
            id: generateId(),
            role: 'assistant',
            content:
              language === 'es'
                ? `El documento **"${file.name}"** quedó cargado. Puede preguntar por su contenido.`
                : `The document **"${file.name}"** was loaded. You can ask about its contents.`,
            timestamp: new Date().toISOString(),
          },
        ]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: generateId(),
            role: 'assistant',
            content: uploadErrorText(err, file.name, language),
            timestamp: new Date().toISOString(),
            error: true,
          },
        ]);
      } finally {
        setIsUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [language],
  );

  // ─── Render ────────────────────────────────────────────────────────────────
  if (!open) return null;

  const es = language === 'es';
  const name = es ? 'Asistente' : 'Assistant';
  const close = es ? 'Cerrar asistente' : 'Close assistant';
  const placeholder = es ? 'Escriba su pregunta' : 'Type your question';
  const waiting = isStreaming && !messages.find((m) => m.id === streamingId)?.content;
  const tabs = [
    { id: 'chat', label: es ? 'Conversación' : 'Conversation' },
    { id: 'history', label: es ? 'Historial' : 'History' },
  ] as const;

  return (
    <>
      <div
        aria-hidden="true"
        onClick={() => onOpenChange(false)}
        className="fixed inset-0 top-13 z-40 bg-black/50 lg:hidden"
      />

      <aside
        id="chat-sidebar"
        aria-label={name}
        className={cn(
          'flex flex-col overflow-hidden border-l border-n-200 bg-n-0',
          'fixed bottom-0 right-0 top-13 z-40 w-[min(24rem,100vw)]',
          'lg:static lg:h-full lg:w-96 lg:shrink-0',
        )}
      >
        <header className="flex shrink-0 items-center gap-1 pl-4 pr-2 pt-2">
          <h2 className="font-heading flex-1 truncate text-lg text-n-1000">{name}</h2>
          <Button variant="ghost" className="px-3" onClick={handleNewChat}>
            {es ? 'Nueva consulta' : 'New question'}
          </Button>
          <IconButton label={close} onClick={() => onOpenChange(false)}>
            <XIcon size={18} />
          </IconButton>
        </header>

        <div role="tablist" aria-label={name} className="flex shrink-0 gap-5 border-b border-n-200 px-4">
          {tabs.map(({ id, label }) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                '-mb-px h-10 border-b-2 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gold-500',
                tab === id
                  ? 'border-gold-500 font-medium text-n-1000'
                  : 'border-transparent text-n-700 hover:text-n-1000',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'history' ? (
          <HistoryPanel
            conversations={conversations}
            activeId={conversationId}
            onSelect={handleSelectConversation}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            language={language}
          />
        ) : (
          <>
            <div
              ref={scrollRef}
              data-lenis-prevent
              className="styled-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-4"
              role="log"
              aria-live="polite"
              aria-relevant="additions"
            >
              {messages.map((m) => (
                <Message
                  key={m.id}
                  msg={m}
                  language={language}
                  streaming={m.id === streamingId || m.id === 'welcome'}
                  currentPath={pathname ?? ''}
                  onNavigate={(href) => router.push(href)}
                />
              ))}
              {waiting && (
                <Working className="py-4">
                  {es ? 'Preparando la respuesta' : 'Preparing the answer'}
                </Working>
              )}
            </div>

            <div className="shrink-0 border-t border-n-200 p-3">
              <Composer
                textareaRef={textareaRef}
                rows={2}
                value={input}
                onValueChange={setInput}
                onKeyDown={handleKeyDown}
                onSubmit={handleSubmit}
                onStop={handleStop}
                busy={isStreaming}
                sendLabel={es ? 'Enviar' : 'Send'}
                stopLabel={es ? 'Detener' : 'Stop'}
                placeholder={placeholder}
                aria-label={placeholder}
                tools={
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".txt,.md,.csv,.json,.xml,.pdf,.xlsx,.xls,.doc,.docx,.jpg,.jpeg,.png,.gif,.webp"
                      onChange={handleFileSelect}
                      className="hidden"
                    />
                    <IconButton
                      label={es ? 'Adjuntar archivo' : 'Attach file'}
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploading || isStreaming}
                    >
                      <PaperclipIcon size={18} />
                    </IconButton>
                    {isUploading && (
                      <Working className="text-xs">
                        {es ? 'Leyendo el archivo' : 'Reading the file'}
                      </Working>
                    )}
                  </>
                }
              />
            </div>
          </>
        )}
      </aside>
    </>
  );
}

export default ChatSidebar;
