'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { trapTabKey } from '@/hooks/useFocusTrap';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
  Search,
  MessageSquarePlus,
  FileDown,
  FolderPlus,
  LayoutDashboard,
  Trash2,
  Mic,
  Shield,
  Receipt,
  Scale,
  Brain,
  Clock,
  Command,
  CornerDownLeft,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { listConversations, type Conversation } from '@/lib/storage/conversation-history';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  language: 'es' | 'en';
  onAction?: (actionId: string) => void;
}

interface CommandItem {
  id: string;
  icon: typeof Search;
  title: string;
  subtitle?: string;
  shortcut?: string;
  section: 'actions' | 'usecases' | 'recent';
}

// ---------------------------------------------------------------------------
// i18n labels
// ---------------------------------------------------------------------------

const LABELS = {
  es: {
    placeholder: 'Buscar comandos, casos de uso...',
    actions: 'Acciones rápidas',
    usecases: 'Casos de uso',
    recent: 'Casos recientes',
    noResults: 'Sin resultados',
    newConsultation: 'Nueva consulta',
    newConsultationSub: 'Iniciar una conversación nueva',
    openIntake: 'Abrir nuevo caso',
    openIntakeSub: 'Intake — todos los tipos de caso',
    openComando: 'Centro de Comando (pilares)',
    openComandoSub: 'Tablero ejecutivo de los 4 pilares',
    exportPdf: 'Exportar PDF',
    exportPdfSub: 'Descargar el análisis actual',
    clearChat: 'Limpiar chat',
    clearChatSub: 'Borrar la conversación actual',
    toggleVoice: 'Activar voz',
    toggleVoiceSub: 'Entrada por micrófono',
    dianDefense: 'Defensa DIAN',
    dianDefenseSub: 'Requerimientos y recursos tributarios',
    taxRefund: 'Devolución de impuestos',
    taxRefundSub: 'Solicitudes de saldo a favor',
    dueDiligence: 'Due Diligence',
    dueDiligenceSub: 'Revisión de cumplimiento fiscal',
    financialIntel: 'Inteligencia financiera',
    financialIntelSub: 'Análisis de riesgos SAGRILAFT',
  },
  en: {
    placeholder: 'Search commands, use cases...',
    actions: 'Quick actions',
    usecases: 'Use cases',
    recent: 'Recent cases',
    noResults: 'No results',
    newConsultation: 'New consultation',
    newConsultationSub: 'Start a new conversation',
    openIntake: 'Open new case',
    openIntakeSub: 'Intake — every case type',
    openComando: 'Command Center (pillars)',
    openComandoSub: 'Executive board of the 4 pillars',
    exportPdf: 'Export PDF',
    exportPdfSub: 'Download the current analysis',
    clearChat: 'Clear chat',
    clearChatSub: 'Clear the current conversation',
    toggleVoice: 'Toggle voice',
    toggleVoiceSub: 'Microphone input',
    dianDefense: 'DIAN Defense',
    dianDefenseSub: 'Tax requirements and appeals',
    taxRefund: 'Tax refund',
    taxRefundSub: 'Credit balance requests',
    dueDiligence: 'Due Diligence',
    dueDiligenceSub: 'Tax compliance review',
    financialIntel: 'Financial Intelligence',
    financialIntelSub: 'SAGRILAFT risk analysis',
  },
} as const;

// ---------------------------------------------------------------------------
// Fuzzy match helper
// ---------------------------------------------------------------------------

function fuzzyMatch(query: string, text: string): boolean {
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  let qi = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) qi++;
  }
  return qi === q.length;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

function readRecentItems(): CommandItem[] {
  return listConversations()
    .slice(0, 5)
    .map((c: Conversation) => ({
      id: `recent-${c.id}`,
      icon: Clock,
      title: c.title,
      subtitle: c.useCase,
      section: 'recent' as const,
    }));
}

export function CommandPalette({ isOpen, onClose, language, onAction }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const prefersReduced = useReducedMotion();
  const t = LABELS[language];

  // Build static items -------------------------------------------------------

  const staticItems = useMemo<CommandItem[]>(() => [
    // Quick Actions
    { id: 'open-intake',      icon: FolderPlus,        title: t.openIntake,      subtitle: t.openIntakeSub,      shortcut: 'I', section: 'actions' },
    { id: 'open-comando',     icon: LayoutDashboard,   title: t.openComando,     subtitle: t.openComandoSub,     section: 'actions' },
    { id: 'new-consultation', icon: MessageSquarePlus, title: t.newConsultation, subtitle: t.newConsultationSub, shortcut: 'N', section: 'actions' },
    { id: 'export-pdf',       icon: FileDown,          title: t.exportPdf,       subtitle: t.exportPdfSub,       shortcut: 'E', section: 'actions' },
    { id: 'clear-chat',       icon: Trash2,            title: t.clearChat,       subtitle: t.clearChatSub,       shortcut: 'D', section: 'actions' },
    { id: 'toggle-voice',     icon: Mic,               title: t.toggleVoice,     subtitle: t.toggleVoiceSub,     shortcut: 'V', section: 'actions' },
    // Use Cases
    { id: 'dian-defense',     icon: Shield,  title: t.dianDefense,   subtitle: t.dianDefenseSub,   section: 'usecases' },
    { id: 'tax-refund',       icon: Receipt, title: t.taxRefund,     subtitle: t.taxRefundSub,     section: 'usecases' },
    { id: 'due-diligence',    icon: Scale,   title: t.dueDiligence,  subtitle: t.dueDiligenceSub,  section: 'usecases' },
    { id: 'financial-intel',  icon: Brain,   title: t.financialIntel, subtitle: t.financialIntelSub, section: 'usecases' },
  ], [t]);

  // Load recent conversations ------------------------------------------------

  const [recentItems, setRecentItems] = useState<CommandItem[]>([]);

  // Cada apertura empieza limpia: búsqueda vacía, primera opción y recientes
  // releídos de localStorage. Se ajusta durante el render de la transición para
  // que la paleta nunca se pinte con el estado de la apertura anterior.
  const [wasOpen, setWasOpen] = useState(false);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setRecentItems(readRecentItems());
    }
  }

  // Filtered items ------------------------------------------------------------

  const allItems = useMemo(() => [...staticItems, ...recentItems], [staticItems, recentItems]);

  const filteredItems = useMemo(() => {
    if (!query.trim()) return allItems;
    return allItems.filter(
      (item) =>
        fuzzyMatch(query, item.title) ||
        (item.subtitle && fuzzyMatch(query, item.subtitle))
    );
  }, [query, allItems]);

  // Group by section ----------------------------------------------------------

  const grouped = useMemo(() => {
    const sections: { key: string; label: string; items: CommandItem[] }[] = [];
    const sectionOrder: { key: CommandItem['section']; label: string }[] = [
      { key: 'actions',  label: t.actions },
      { key: 'usecases', label: t.usecases },
      { key: 'recent',   label: t.recent },
    ];
    for (const s of sectionOrder) {
      const items = filteredItems.filter((i) => i.section === s.key);
      if (items.length > 0) sections.push({ key: s.key, label: s.label, items });
    }
    return sections;
  }, [filteredItems, t]);

  // Flat list for keyboard navigation -----------------------------------------

  const flatItems = useMemo(() => grouped.flatMap((s) => s.items), [grouped]);
  // La lista puede encogerse bajo la selección (al filtrar): se acota al leer.
  const activeIndex = Math.min(selectedIndex, Math.max(0, flatItems.length - 1));

  // Focus on open + restore on close ------------------------------------------

  useEffect(() => {
    if (isOpen) {
      previouslyFocused.current =
        typeof document !== 'undefined'
          ? (document.activeElement as HTMLElement | null)
          : null;
      // Auto-focus with a small delay to let the animation begin
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return () => {
        // Restore focus to the trigger element when palette closes
        previouslyFocused.current?.focus?.();
      };
    }
  }, [isOpen]);

  // Close on Escape — document-level so focus loss during the spring
  // animation doesn't swallow the event. ------------------------------------

  useEffect(() => {
    if (!isOpen) return;
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [isOpen, onClose]);

  // Scroll selected item into view --------------------------------------------

  useEffect(() => {
    if (!listRef.current) return;
    const selected = listRef.current.querySelector('[data-selected="true"]');
    if (selected) {
      selected.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  // Action handler ------------------------------------------------------------

  const handleSelect = useCallback(
    (item: CommandItem) => {
      onAction?.(item.id);
      onClose();
    },
    [onAction, onClose]
  );

  // Keyboard handler ----------------------------------------------------------

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          setSelectedIndex((activeIndex + 1) % Math.max(1, flatItems.length));
          break;
        case 'ArrowUp':
          e.preventDefault();
          setSelectedIndex((activeIndex - 1 + flatItems.length) % Math.max(1, flatItems.length));
          break;
        case 'Enter':
          // Sólo desde la búsqueda: sobre el botón «esc», Enter debe cerrar.
          if (e.target !== inputRef.current) return;
          e.preventDefault();
          if (flatItems[activeIndex]) handleSelect(flatItems[activeIndex]);
          break;
        case 'Tab': {
          // Focus trap: keep Tab cycling inside the palette.
          if (panelRef.current) trapTabKey(e, panelRef.current);
          break;
        }
      }
    },
    [flatItems, activeIndex, handleSelect]
  );

  // Global Cmd+K / Ctrl+K toggle lives in the parent shell. Escape is
  // handled by a document-level listener (above) so focus loss during the
  // open animation doesn't swallow it.

  // Track flat index across sections ------------------------------------------

  let flatIndex = -1;

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop — z-[80] sits above the EliteHeader (z-50) and its
              user-menu dropdown (z-[60]) so an open dropdown doesn't bleed
              through the palette overlay. Stays below GlassModal/IntakeModal
              (z-[100]) which can co-exist (e.g. palette opens an intake). */}
          <motion.div
            className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
            aria-hidden="true"
          />

          {/* Palette */}
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={language === 'es' ? 'Paleta de comandos' : 'Command palette'}
            className="fixed inset-0 z-[80] flex items-start justify-center pt-[min(20vh,160px)]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <motion.div
              ref={panelRef}
              className="w-full max-w-[560px] mx-4 glass-elite-elevated rounded-xl overflow-hidden"
              initial={prefersReduced ? false : { scale: 0.96, y: -8 }}
              animate={{ scale: 1, y: 0 }}
              exit={prefersReduced ? undefined : { scale: 0.96, y: -8 }}
              transition={
                prefersReduced ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 32 }
              }
              onKeyDown={handleKeyDown}
            >
              {/* Search input */}
              <div className="flex items-center gap-3 px-4 border-b border-n-200">
                <Search className="w-4 h-4 text-n-600 shrink-0" aria-hidden="true" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setSelectedIndex(0);
                  }}
                  placeholder={t.placeholder}
                  className="flex-1 h-12 bg-transparent text-sm font-mono text-n-1000 placeholder:text-n-500 outline-none"
                  aria-label={t.placeholder}
                  aria-activedescendant={flatItems[activeIndex] ? `cmd-item-${flatItems[activeIndex].id}` : undefined}
                  role="combobox"
                  aria-expanded="true"
                  aria-controls="command-palette-list"
                  aria-autocomplete="list"
                />
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={language === 'es' ? 'esc — Cerrar paleta' : 'esc — Close palette'}
                  className="inline-flex min-h-6 items-center gap-0.5 text-2xs text-n-700 font-mono outline-none rounded-xs hover:text-n-900 focus-visible:ring-1 focus-visible:ring-gold-500 transition-colors cursor-pointer"
                >
                  <kbd className="bg-n-100 border border-n-300 text-n-800 px-1.5 py-0.5 rounded-xs">esc</kbd>
                </button>
              </div>

              {/* Results list */}
              <div
                ref={listRef}
                id="command-palette-list"
                role="listbox"
                aria-label={language === 'es' ? 'Comandos' : 'Commands'}
                data-lenis-prevent
                className="max-h-[min(50vh,400px)] overflow-y-auto analysis-scroll"
              >
                {flatItems.length === 0 ? (
                  <div className="px-4 py-8 text-center text-sm text-n-700">
                    {t.noResults}
                  </div>
                ) : (
                  grouped.map((section) => (
                    <div
                      key={section.key}
                      role="group"
                      aria-labelledby={`cmd-section-${section.key}`}
                      className="py-2"
                    >
                      {/* Section header */}
                      <div id={`cmd-section-${section.key}`} role="presentation" className="px-4 pb-1.5 pt-1 text-2xs uppercase tracking-eyebrow text-n-700 font-mono font-medium select-none">
                        {section.label}
                      </div>

                      {/* Items */}
                      {section.items.map((item) => {
                        flatIndex++;
                        const isSelected = flatIndex === activeIndex;
                        const Icon = item.icon;
                        const currentIndex = flatIndex; // capture for click handler

                        return (
                          <button
                            key={item.id}
                            id={`cmd-item-${item.id}`}
                            type="button"
                            role="option"
                            // El foco se queda en la búsqueda (aria-activedescendant).
                            tabIndex={-1}
                            aria-selected={isSelected}
                            data-selected={isSelected}
                            onClick={() => handleSelect(item)}
                            onMouseEnter={() => setSelectedIndex(currentIndex)}
                            className={cn(
                              'w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors duration-75 outline-none',
                              isSelected
                                ? 'bg-gold-300/10 border-l-2 border-l-gold-500'
                                : 'bg-transparent border-l-2 border-l-transparent hover:bg-n-100'
                            )}
                          >
                            <div className={cn(
                              'w-8 h-8 rounded-xs flex items-center justify-center shrink-0',
                              isSelected ? 'bg-n-100 border border-gold-500/30' : 'bg-n-100'
                            )}>
                              <Icon className="w-4 h-4 text-n-700" aria-hidden="true" />
                            </div>

                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-n-1000 truncate">
                                {item.title}
                              </p>
                              {item.subtitle && (
                                <p className="text-xs text-n-600 truncate">
                                  {item.subtitle}
                                </p>
                              )}
                            </div>

                            {item.shortcut && (
                              <kbd className="hidden sm:inline-flex items-center shrink-0 bg-n-100 border border-n-300 text-2xs text-n-800 px-1.5 py-0.5 rounded-xs font-mono">
                                {item.shortcut}
                              </kbd>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>

              {/* Footer hints */}
              <div className="flex items-center gap-4 px-4 py-2 border-t border-n-200 text-2xs text-n-700 font-mono">
                <span className="inline-flex items-center gap-1">
                  <ArrowUp className="w-3 h-3" aria-hidden="true" />
                  <ArrowDown className="w-3 h-3" aria-hidden="true" />
                  <span>{language === 'es' ? 'navegar' : 'navigate'}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <CornerDownLeft className="w-3 h-3" aria-hidden="true" />
                  <span>{language === 'es' ? 'seleccionar' : 'select'}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Command className="w-3 h-3" aria-hidden="true" />
                  <span>K</span>
                  <span>{language === 'es' ? 'cerrar' : 'close'}</span>
                </span>
              </div>
            </motion.div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
