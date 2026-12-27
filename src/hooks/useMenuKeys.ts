'use client';

import { useEffect, useEffectEvent, type RefObject } from 'react';

/**
 * Teclado de un menú desplegable (`role="menu"`): al abrir enfoca la primera
 * opción, las flechas y Home/End la mueven, Escape cierra y devuelve el foco al
 * disparador, y Tab cierra. `root` contiene el disparador (`aria-haspopup`) y
 * el menú.
 */
export function useMenuKeys(
  root: RefObject<HTMLElement | null>,
  open: boolean,
  onClose: () => void,
) {
  const close = useEffectEvent(onClose);

  useEffect(() => {
    const node = root.current;
    if (!open || !node) return;
    const items = () => Array.from(node.querySelectorAll<HTMLElement>('[role^="menuitem"]'));
    items()[0]?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        node.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus();
        close();
        return;
      }
      if (e.key === 'Tab') {
        close();
        return;
      }
      const list = items();
      const at = list.indexOf(document.activeElement as HTMLElement);
      const to = {
        ArrowDown: (at + 1) % list.length,
        ArrowUp: at <= 0 ? list.length - 1 : at - 1,
        Home: 0,
        End: list.length - 1,
      }[e.key];
      if (to === undefined || list.length === 0) return;
      e.preventDefault();
      list[to].focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [root, open]);
}
