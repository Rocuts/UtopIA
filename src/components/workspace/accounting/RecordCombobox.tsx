'use client';

/**
 * RecordCombobox — busca un registro (cuenta, tercero, centro de costo) por
 * código o por nombre.
 *
 * Hecho para teclado: escribir, Enter elige y el foco sigue en la captura. Con
 * `onCreate`, si lo buscado no existe la lista ofrece crearlo ahí mismo.
 * La lista se pinta con `position: fixed` para no quedar recortada dentro de
 * una tabla con desplazamiento lateral.
 *
 * Patrón combobox de WAI-ARIA 1.2: listbox + option + `aria-activedescendant`.
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { XIcon } from '@/components/ui/icons';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';
import { controlClass } from './ui';

export interface RecordComboboxProps<T extends { id: string }> {
  value: T | null;
  onSelect: (record: T | null) => void;
  /** Consulta al servidor; debe ser estable entre renders. Lanza si falla. */
  search: (text: string) => Promise<T[]>;
  /** Código (columna fija) y nombre con que se lee el registro. */
  label: (record: T) => { code: string; name: string; note?: string };
  /** Texto de la casilla con un registro elegido. Por defecto, código y nombre. */
  display?: (record: T) => string;
  texts: { clear: string; empty: string; failed: string; create?: (text: string) => string };
  /** Abre la creación con lo tecleado. Sin esto, la lista sólo busca. */
  onCreate?: (text: string) => void;
  /** Tras elegir: para llevar el foco a la casilla siguiente. */
  onPicked?: () => void;
  /** Id del campo, para una etiqueta visible con `htmlFor`. */
  id?: string;
  /** Nombre accesible cuando no hay etiqueta visible. */
  ariaLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  /** `grid` = casilla de la rejilla de captura, sin borde propio. */
  variant?: 'field' | 'grid';
  /** Rejilla: columna para ↑/↓ y si Enter puede saltarla. */
  gridColumn?: string;
  optional?: boolean;
  className?: string;
}

const DEBOUNCE_MS = 200;
const LIST_HEIGHT = 288;

export function RecordCombobox<T extends { id: string }>({
  value,
  onSelect,
  search: runSearch,
  label,
  display = (r) => `${label(r).code} ${label(r).name}`,
  texts,
  onCreate,
  onPicked,
  id,
  ariaLabel,
  placeholder,
  disabled,
  variant = 'field',
  gridColumn,
  optional = false,
  className,
}: RecordComboboxProps<T>) {
  const { language } = useLanguage();
  const es = language === 'es';
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const requestSeqRef = useRef(0);
  // Enter antes de que lleguen los resultados: se elige el primero al llegar.
  const pickOnLoadRef = useRef(false);

  const [open, setOpen] = useState(false);
  // Texto tecleado con la lista abierta; `null` = mostrar el registro elegido.
  const [draft, setDraft] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<T[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [failed, setFailed] = useState(false);
  const [box, setBox] = useState<React.CSSProperties>({});

  const search = (draft ?? '').trim();
  const fresh = loadedFor === search;
  // Lo buscado no aparece: la última opción de la lista es crearlo.
  const creates = Boolean(onCreate && texts.create && fresh && !failed && search);
  const optionCount = suggestions.length + (creates ? 1 : 0);

  const closeList = useCallback(() => {
    pickOnLoadRef.current = false;
    setOpen(false);
    setDraft(null);
    // Una carga fallida se reintenta al volver a abrir la lista.
    if (failed) setLoadedFor(null);
  }, [failed]);

  const pick = useCallback(
    (record: T) => {
      onSelect(record);
      closeList();
      onPicked?.();
    },
    [onSelect, closeList, onPicked],
  );

  // El efecto de búsqueda no debe repetirse porque el padre cambie de callback.
  const pickRef = useRef(pick);
  useEffect(() => {
    pickRef.current = pick;
  }, [pick]);

  useEffect(() => {
    if (!open || fresh) return;
    const timer = setTimeout(async () => {
      // Una respuesta lenta no debe pisar la de una búsqueda posterior.
      const seq = ++requestSeqRef.current;
      let list: T[] = [];
      let ok = false;
      try {
        list = await runSearch(search);
        ok = true;
      } catch {
        /* se muestra como fallo de carga */
      }
      if (seq !== requestSeqRef.current) return;
      setSuggestions(list);
      setFailed(!ok);
      // Sin nada tecleado no hay opción marcada: Enter no debe elegir por azar.
      setHighlight(search ? 0 : -1);
      setLoadedFor(search);
      if (pickOnLoadRef.current && list[0]) pickRef.current(list[0]);
      pickOnLoadRef.current = false;
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [open, fresh, search, runSearch]);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = inputRef.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.min(Math.max(r.width, 320), window.innerWidth - 16);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      const below = window.innerHeight - r.bottom;
      setBox(
        below < LIST_HEIGHT && r.top > below
          ? { left, width, bottom: window.innerHeight - r.top + 4 }
          : { left, width, top: r.bottom + 4 },
      );
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  const createId = `${listboxId}-crear`;
  const activeId =
    open && fresh
      ? suggestions[highlight]
        ? `${listboxId}-${suggestions[highlight].id}`
        : creates && highlight === suggestions.length
          ? createId
          : undefined
      : undefined;
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  function create() {
    const text = search;
    closeList();
    // Lo que se cree debe aparecer en la próxima búsqueda igual.
    setLoadedFor(null);
    onCreate?.(text);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setHighlight((h) => Math.max(0, Math.min(h + step, optionCount - 1)));
    } else if (e.key === 'Enter') {
      // Con registro elegido y nada tecleado, Enter no lo cambia: la rejilla avanza.
      if (value && draft === null) return;
      e.preventDefault();
      if (!open) setOpen(true);
      if (!fresh) pickOnLoadRef.current = search !== '';
      else if (suggestions[highlight]) pick(suggestions[highlight]);
      else if (activeId === createId) create();
    } else if (e.key === 'Escape' && open) {
      // Cierra sólo la lista, no el diálogo o formulario que contiene el campo.
      e.stopPropagation();
      closeList();
    }
  }

  return (
    <div className="relative w-full">
      <input
        ref={inputRef}
        id={id}
        aria-label={ariaLabel}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={activeId}
        data-celda={variant === 'grid' ? (optional ? 'opcional' : '') : undefined}
        data-columna={gridColumn}
        value={draft ?? (value ? display(value) : '')}
        placeholder={placeholder}
        disabled={disabled}
        onFocus={(e) => {
          e.target.select();
          // En la rejilla la lista espera a la primera tecla o al clic: al pasar
          // de renglón taparía las acciones de abajo.
          if (!value && variant === 'field') setOpen(true);
        }}
        onClick={() => {
          if (!value) setOpen(true);
        }}
        onBlur={closeList}
        onChange={(e) => {
          pickOnLoadRef.current = false;
          setDraft(e.target.value);
          setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        className={cn(variant === 'grid' ? gridCellClass : controlClass, value && 'pr-9', className)}
      />
      {value && !disabled && (
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onSelect(null);
            setDraft(null);
            inputRef.current?.focus();
            setOpen(true);
          }}
          className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-n-600 hover:text-n-1000"
          aria-label={texts.clear}
        >
          <XIcon className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          style={{ ...box, maxHeight: LIST_HEIGHT }}
          onMouseDown={(e) => e.preventDefault()}
          className="fixed z-50 overflow-y-auto rounded-md border border-n-400 bg-n-0 py-1 text-sm shadow-e3"
        >
          {(!fresh || suggestions.length === 0) && (
            <li role="presentation" className="px-3 py-2 text-n-700">
              {!fresh
                ? es
                  ? 'Buscando…'
                  : 'Searching…'
                : failed
                  ? texts.failed
                  : texts.empty}
            </li>
          )}
          {fresh &&
            suggestions.map((record, i) => (
              <li
                key={record.id}
                id={`${listboxId}-${record.id}`}
                role="option"
                aria-selected={i === highlight}
                onMouseEnter={() => setHighlight(i)}
                onClick={() => pick(record)}
                className={cn(
                  'flex cursor-pointer items-baseline gap-3 px-3 py-1.5 text-n-1000',
                  i === highlight && 'bg-selected',
                )}
              >
                <span className="min-w-20 shrink-0 tabular-nums">{label(record).code}</span>
                <span className="min-w-0 flex-1">{label(record).name}</span>
                {label(record).note && (
                  <span className="shrink-0 text-xs text-n-700">{label(record).note}</span>
                )}
              </li>
            ))}
          {creates && (
            <li
              id={createId}
              role="option"
              aria-selected={highlight === suggestions.length}
              onMouseEnter={() => setHighlight(suggestions.length)}
              onClick={create}
              className={cn(
                'cursor-pointer border-t border-n-200 px-3 py-2 font-semibold text-n-1000',
                highlight === suggestions.length && 'bg-selected',
              )}
            >
              {texts.create?.(search)}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** Casilla de la rejilla de captura: sin borde propio, lo pone la tabla. */
export const gridCellClass = cn(
  'h-10 w-full bg-transparent px-2 text-sm text-n-1000 placeholder:text-n-600',
  'focus:bg-selected focus-visible:outline-2 focus-visible:-outline-offset-2! focus-visible:outline-gold-500',
  'aria-invalid:bg-danger/10',
);
