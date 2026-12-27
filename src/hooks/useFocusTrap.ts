'use client';

import { useEffect, useEffectEvent, type RefObject } from 'react';

const FOCUSABLE_SELECTORS =
  'button, [href], input:not([type="hidden"]), select, textarea, summary, [tabindex]';

/** Controles que Tab alcanza dentro de `node`, en orden de documento. */
export function focusableElements(node: HTMLElement): HTMLElement[] {
  return Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS)).filter(
    (el) =>
      !el.hasAttribute('disabled') &&
      el.getAttribute('tabindex') !== '-1' &&
      !el.closest('[hidden], [inert]') &&
      // `display: none` (p. ej. un input de archivo oculto con la clase `hidden`).
      (typeof el.checkVisibility !== 'function' || el.checkVisibility()),
  );
}

/**
 * Cicla Tab / Shift+Tab dentro de `node`; si el foco se escapó, lo devuelve.
 * Devuelve `true` si movió el foco (y canceló el evento).
 */
export function trapTabKey(
  event: { shiftKey: boolean; preventDefault: () => void },
  node: HTMLElement,
): boolean {
  const items = focusableElements(node);
  const active = document.activeElement as HTMLElement | null;
  let target: HTMLElement | null = null;
  if (items.length === 0) {
    target = node;
  } else if (!active || !node.contains(active)) {
    target = event.shiftKey ? items[items.length - 1] : items[0];
  } else if (event.shiftKey && (active === items[0] || active === node)) {
    target = items[items.length - 1];
  } else if (!event.shiftKey && active === items[items.length - 1]) {
    target = items[0];
  }
  if (!target) return false;
  event.preventDefault();
  target.focus();
  return true;
}

/**
 * Traps focus inside the provided ref while active. Restores focus to the previously
 * focused element when deactivated. Calls onEscape when the user presses Escape.
 *
 * `onEscape` puede ser una función nueva en cada render: no reinicia la trampa.
 * Un widget interno que consuma Escape (una lista desplegable) llama a
 * `preventDefault()` y el diálogo no se cierra.
 */
export function useFocusTrap(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  onEscape?: () => void,
) {
  const escape = useEffectEvent((e: KeyboardEvent) => {
    if (!onEscape || e.defaultPrevented) return;
    e.preventDefault();
    onEscape();
  });

  useEffect(() => {
    if (!active) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const node = ref.current;
    if (!node) return;

    // Respeta un foco inicial que el propio diálogo ya haya colocado dentro.
    if (!node.contains(previouslyFocused)) {
      const first = focusableElements(node)[0];
      if (first) {
        first.focus();
      } else {
        node.setAttribute('tabindex', '-1');
        node.focus();
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') escape(e);
      else if (e.key === 'Tab') trapTabKey(e, node);
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && !node.contains(previouslyFocused)) previouslyFocused.focus?.();
    };
  }, [ref, active]);
}
