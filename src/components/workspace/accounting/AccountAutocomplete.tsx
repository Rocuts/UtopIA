'use client';

/**
 * AccountAutocomplete — busca una cuenta auxiliar por código o por nombre.
 *
 * Sólo ofrece auxiliares (`?postable=1`), que son las que reciben movimientos.
 * Hecho para teclado: escribir, Enter elige y el foco sigue en la captura.
 * La lista se pinta con `position: fixed` para no quedar recortada dentro de
 * una tabla con desplazamiento lateral.
 *
 * Patrón combobox de WAI-ARIA 1.2: listbox + option + `aria-activedescendant`.
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { XIcon } from '@/components/ui/icons';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';
import type { AccountType } from './account-type';
import { controlClass } from './ui';

export interface AccountSuggestion {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  isPostable: boolean;
  requiresThirdParty: boolean;
  requiresCostCenter: boolean;
}

export interface AccountAutocompleteProps {
  value: AccountSuggestion | null;
  onSelect: (account: AccountSuggestion | null) => void;
  /** Tras elegir una cuenta: para llevar el foco a la casilla siguiente. */
  onPicked?: () => void;
  /** Id del campo, para una etiqueta visible con `htmlFor`. */
  id?: string;
  /** Nombre accesible cuando no hay etiqueta visible. */
  ariaLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  /** `grid` = casilla de la rejilla de captura, sin borde propio. */
  variant?: 'field' | 'grid';
}

const DEBOUNCE_MS = 200;
const LIST_HEIGHT = 288;

export function AccountAutocomplete({
  value,
  onSelect,
  onPicked,
  id,
  ariaLabel,
  placeholder,
  disabled,
  variant = 'field',
}: AccountAutocompleteProps) {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const requestSeqRef = useRef(0);
  // Enter antes de que lleguen los resultados: se elige el primero al llegar.
  const pickOnLoadRef = useRef(false);

  const [open, setOpen] = useState(false);
  // Texto tecleado con la lista abierta; `null` = mostrar la cuenta elegida.
  const [draft, setDraft] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<AccountSuggestion[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [failed, setFailed] = useState(false);
  const [box, setBox] = useState<React.CSSProperties>({});

  const search = (draft ?? '').trim();
  const fresh = loadedFor === search;

  const closeList = useCallback(() => {
    pickOnLoadRef.current = false;
    setOpen(false);
    setDraft(null);
    // Una carga fallida se reintenta al volver a abrir la lista.
    if (failed) setLoadedFor(null);
  }, [failed]);

  const pick = useCallback(
    (acc: AccountSuggestion) => {
      onSelect(acc);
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
      const params = new URLSearchParams({ postable: '1' });
      if (search) params.set('search', search);
      else params.set('limit', '15');
      let list: AccountSuggestion[] = [];
      let ok = false;
      try {
        const res = await fetch(`/api/accounting/accounts?${params.toString()}`);
        if (res.ok) {
          const json = (await res.json()) as { accounts?: AccountSuggestion[] } | AccountSuggestion[];
          list = Array.isArray(json) ? json : (json.accounts ?? []);
          ok = true;
        }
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
  }, [open, fresh, search]);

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

  const activeId =
    open && fresh && suggestions[highlight] ? `${listboxId}-${suggestions[highlight].id}` : undefined;
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setHighlight((h) => Math.max(0, Math.min(h + step, suggestions.length - 1)));
    } else if (e.key === 'Enter') {
      // Con cuenta elegida y nada tecleado, Enter no la cambia: la rejilla avanza.
      if (value && draft === null) return;
      e.preventDefault();
      if (!open) setOpen(true);
      if (!fresh) pickOnLoadRef.current = search !== '';
      else if (suggestions[highlight]) pick(suggestions[highlight]);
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
        data-celda={variant === 'grid' ? '' : undefined}
        value={draft ?? (value ? `${value.code} ${value.name}` : '')}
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
        className={cn(variant === 'grid' ? gridCellClass : controlClass, value && 'pr-9')}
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
          aria-label={es ? 'Quitar cuenta' : 'Clear account'}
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
                  ? es
                    ? 'No se pudieron cargar las cuentas.'
                    : 'Accounts could not be loaded.'
                  : es
                    ? 'Ninguna cuenta auxiliar coincide.'
                    : 'No postable account matches.'}
            </li>
          )}
          {fresh &&
            suggestions.map((acc, i) => (
              <li
                key={acc.id}
                id={`${listboxId}-${acc.id}`}
                role="option"
                aria-selected={i === highlight}
                onMouseEnter={() => setHighlight(i)}
                onClick={() => pick(acc)}
                className={cn(
                  'flex cursor-pointer items-baseline gap-3 px-3 py-1.5 text-n-1000',
                  i === highlight && 'bg-selected',
                )}
              >
                <span className="w-20 shrink-0 tabular-nums">{acc.code}</span>
                <span className="min-w-0 flex-1">{acc.name}</span>
                <span className="shrink-0 text-xs text-n-700">
                  {t.accounting.type[acc.type] ?? acc.type}
                </span>
              </li>
            ))}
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
