'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { MagnifyingGlassIcon } from '@/components/ui/icons';
import { useWorkspace } from '@/context/WorkspaceContext';
import { trapTabKey } from '@/hooks/useFocusTrap';
import { listConversations } from '@/lib/storage/conversation-history';
import { useModoSinBase } from '@/context/ModoSinBaseContext';
import { cn } from '@/lib/utils';
import { caseName } from './chat/CaseHeader';
import { navVisible } from './shell/nav-map';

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
  title: string;
  /** Dónde queda la pantalla o de qué tipo es la consulta. */
  detail?: string;
  /** Pantalla que abre. Sin `href`, la acción la resuelve el shell. */
  href?: string;
  useCase?: string;
  section: 'actions' | 'screens' | 'usecases' | 'recent';
}

const LABELS = {
  es: {
    name: 'Buscar en 1+1',
    placeholder: 'Buscar una pantalla o una acción',
    actions: 'Acciones',
    screens: 'Pantallas',
    usecases: 'Consultas',
    recent: 'Consultas recientes',
    noResults: 'Nada coincide con esa búsqueda. Pruebe con el nombre de la pantalla.',
    newConsultation: 'Nueva consulta',
    openIntake: 'Caso nuevo',
    exportPdf: 'Descargar la consulta abierta en PDF',
    clearChat: 'Cerrar la consulta abierta',
    settings: 'Configuración',
    consult: 'Consultar',
    close: 'Cerrar',
    untitled: 'Sin título',
    hint: 'Flechas para moverse, Enter para abrir, Esc para cerrar',
  },
  en: {
    name: 'Search 1+1',
    placeholder: 'Search for a screen or an action',
    actions: 'Actions',
    screens: 'Screens',
    usecases: 'Consultations',
    recent: 'Recent consultations',
    noResults: 'Nothing matches that search. Try the name of the screen.',
    newConsultation: 'New consultation',
    openIntake: 'New case',
    exportPdf: 'Download the open consultation as PDF',
    clearChat: 'Close the open consultation',
    settings: 'Settings',
    consult: 'Ask about',
    close: 'Close',
    untitled: 'Untitled',
    hint: 'Arrow keys to move, Enter to open, Esc to close',
  },
} as const;

/** Consultas que el shell sabe abrir, con el tipo de caso que les da nombre. */
const CONSULTATIONS = [
  ['dian-defense', 'dian-defense'],
  ['tax-refund', 'tax-refund'],
  ['due-diligence', 'due-diligence'],
  ['financial-intel', 'financial-intelligence'],
] as const;

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Todas las palabras de la búsqueda, sin importar tildes ni orden. */
function matches(query: string, item: CommandItem): boolean {
  const text = plain(`${item.title} ${item.detail ?? ''}`);
  return plain(query)
    .split(/\s+/)
    .every((word) => text.includes(word));
}

function readRecentItems(language: 'es' | 'en'): CommandItem[] {
  return listConversations()
    .slice(0, 5)
    .map((c) => ({
      id: `recent-${c.id}`,
      title: c.title || LABELS[language].untitled,
      detail: caseName(c.useCase, language),
      useCase: c.useCase,
      section: 'recent',
    }));
}

export function CommandPalette({ isOpen, onClose, language, onAction }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const { setActiveCase, setActiveCaseType, setActiveMode, setActiveUseCase } = useWorkspace();
  const t = LABELS[language];

  // Build static items -------------------------------------------------------

  const sinBase = useModoSinBase();
  const staticItems = useMemo<CommandItem[]>(() => {
    const screens = navVisible(sinBase).flatMap((section) => [
      section,
      ...(section.children ?? []).map((child) => ({ ...child, parent: section[language] })),
    ]);
    return [
      { id: 'open-intake', title: t.openIntake, section: 'actions' },
      { id: 'new-consultation', title: t.newConsultation, useCase: 'general', section: 'actions' },
      { id: 'export-pdf', title: t.exportPdf, section: 'actions' },
      { id: 'clear-chat', title: t.clearChat, section: 'actions' },
      ...screens.map((screen): CommandItem => ({
        id: screen.href.slice(1).replaceAll('/', '-'),
        title: screen[language],
        detail: 'parent' in screen ? (screen.parent as string) : undefined,
        href: screen.href,
        section: 'screens',
      })),
      { id: 'workspace-settings', title: t.settings, href: '/workspace/settings', section: 'screens' },
      ...CONSULTATIONS.map(([id, useCase]): CommandItem => ({
        id,
        title: `${t.consult} ${caseName(useCase, language).toLowerCase().replace('dian', 'DIAN')}`,
        useCase,
        section: 'usecases',
      })),
    ];
  }, [t, language, sinBase]);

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
      setRecentItems(readRecentItems(language));
    }
  }

  // Filtered items ------------------------------------------------------------

  const allItems = useMemo(() => [...staticItems, ...recentItems], [staticItems, recentItems]);

  const filteredItems = useMemo(() => {
    const trimmed = query.trim();
    return trimmed ? allItems.filter((item) => matches(trimmed, item)) : allItems;
  }, [query, allItems]);

  // Group by section ----------------------------------------------------------

  const grouped = useMemo(() => {
    const sections: { key: string; label: string; items: CommandItem[] }[] = [];
    const sectionOrder: { key: CommandItem['section']; label: string }[] = [
      { key: 'actions', label: t.actions },
      { key: 'recent', label: t.recent },
      { key: 'screens', label: t.screens },
      { key: 'usecases', label: t.usecases },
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
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return () => {
        // Restore focus to the trigger element when palette closes
        previouslyFocused.current?.focus?.();
      };
    }
  }, [isOpen]);

  // Escape se escucha en el documento: funciona aunque el foco se haya perdido.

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
      if (item.useCase) {
        // La consulta se abre con su tipo de caso, y en la pantalla que la muestra.
        setActiveUseCase(item.useCase);
        setActiveCaseType('general_chat');
        setActiveMode('chat');
      }
      if (item.href === '/workspace') {
        // «Inicio» es el tablero: suelta la consulta o el informe abierto.
        setActiveCase(null);
        setActiveCaseType(null);
        setActiveMode('chat');
      }
      if (item.href) router.push(item.href);
      else onAction?.(item.id);
      if (item.useCase && pathname !== '/workspace') router.push('/workspace');
      onClose();
    },
    [onAction, onClose, pathname, router, setActiveCase, setActiveCaseType, setActiveMode, setActiveUseCase]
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
          // Sólo desde la búsqueda: sobre «Cerrar», Enter debe cerrar.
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

  if (!isOpen) return null;

  let flatIndex = -1;

  return (
    <>
      {/* z-[80]: sobre la cabecera y sus menús, bajo los modales (z-[100]). */}
      <div className="fixed inset-0 z-[80] bg-black/50" onClick={onClose} aria-hidden="true" />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.name}
        className="pointer-events-none fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[min(12vh,120px)]"
      >
        <div
          ref={panelRef}
          onKeyDown={handleKeyDown}
          className="pointer-events-auto w-full max-w-[600px] overflow-hidden rounded-md border border-n-200 bg-n-0 shadow-e3"
        >
          <div className="flex items-center gap-3 border-b border-n-200 pl-4 pr-2">
            <MagnifyingGlassIcon size={18} className="shrink-0 text-n-700" aria-hidden="true" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedIndex(0);
              }}
              placeholder={t.placeholder}
              className="h-12 min-w-0 flex-1 bg-transparent text-md text-n-1000 outline-none! placeholder:text-n-600"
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
              className="h-10 rounded-md px-3 text-sm text-n-700 hover:bg-n-100 hover:text-n-1000"
            >
              {t.close}
            </button>
          </div>

          <div
            ref={listRef}
            id="command-palette-list"
            role="listbox"
            aria-label={t.name}
            data-lenis-prevent
            className="styled-scrollbar max-h-[min(60vh,480px)] overflow-y-auto pb-2"
          >
            {flatItems.length === 0 ? (
              <p className="px-4 py-6 text-sm text-n-700">{t.noResults}</p>
            ) : (
              grouped.map((section) => (
                <div key={section.key} role="group" aria-labelledby={`cmd-section-${section.key}`}>
                  <div
                    id={`cmd-section-${section.key}`}
                    role="presentation"
                    className="px-4 pb-1 pt-4 text-xs text-n-600"
                  >
                    {section.label}
                  </div>
                  {section.items.map((item) => {
                    flatIndex++;
                    const isSelected = flatIndex === activeIndex;
                    const currentIndex = flatIndex;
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
                        onMouseMove={() => setSelectedIndex(currentIndex)}
                        className={cn(
                          'flex min-h-10 w-full items-center justify-between gap-4 px-4 py-1.5 text-left text-sm outline-none! md:min-h-9',
                          isSelected && 'bg-selected',
                        )}
                      >
                        <span className="truncate text-n-1000">{item.title}</span>
                        {item.detail && <span className="shrink-0 text-n-700">{item.detail}</span>}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          <p className="hidden border-t border-n-200 px-4 py-2 text-xs text-n-700 md:block">{t.hint}</p>
        </div>
      </div>
    </>
  );
}
