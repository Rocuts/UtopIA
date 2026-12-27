'use client';

/**
 * useCapexEvents — Persistencia de Eventos de Futuro en localStorage.
 *
 * Almacena la lista de CapexEvent bajo la clave
 * `utopia:capex-events:<workspaceId>`. SSR-safe: el servidor y la hidratación
 * ven la lista vacía.
 */

import { useCallback, useMemo } from 'react';
import { z } from 'zod';
import type { CapexEvent } from '@/lib/pillars/futuro-bars';
import { updateLocalStorageItem, useLocalStorageItem } from './useLocalStorageItem';

const CapexEventSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  monthOffset: z.number().int().min(1).max(12),
  amountCop: z.number().nonnegative(),
});
const CapexEventsArraySchema = z.array(CapexEventSchema);

function storageKey(workspaceId: string): string {
  return `utopia:capex-events:${workspaceId}`;
}

const NO_EVENTS: CapexEvent[] = [];

function parseEvents(raw: string | null): CapexEvent[] {
  if (!raw) return NO_EVENTS;
  try {
    const parsed = CapexEventsArraySchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : NO_EVENTS;
  } catch {
    return NO_EVENTS;
  }
}

export interface UseCapexEventsReturn {
  events: CapexEvent[];
  addEvent: (event: Omit<CapexEvent, 'id'>) => void;
  removeEvent: (id: string) => void;
  clearAll: () => void;
}

export function useCapexEvents(workspaceId: string): UseCapexEventsReturn {
  // La fuente única es localStorage: no hay copia en estado que sincronizar. El
  // par de efectos anterior (leer y, en el mismo montaje, escribir la lista aún
  // vacía) podía pisar lo guardado.
  const key = storageKey(workspaceId);
  const raw = useLocalStorageItem(key);
  const events = useMemo(() => parseEvents(raw), [raw]);

  const update = useCallback(
    (updater: (prev: CapexEvent[]) => CapexEvent[]) =>
      updateLocalStorageItem(key, (prev) => JSON.stringify(updater(parseEvents(prev)))),
    [key],
  );

  const addEvent = useCallback((event: Omit<CapexEvent, 'id'>) => {
    // Validate: monthOffset must be 1-12, amountCop must be >= 0.
    const month = Math.round(event.monthOffset);
    const amount = event.amountCop;
    if (month < 1 || month > 12 || amount < 0 || !Number.isFinite(amount)) return;

    const newEvent: CapexEvent = {
      id: crypto.randomUUID(),
      name: event.name.trim() || 'Evento',
      monthOffset: Math.min(12, Math.max(1, month)),
      amountCop: amount,
    };

    update((prev) => [...prev, newEvent]);
  }, [update]);

  const removeEvent = useCallback((id: string) => {
    update((prev) => prev.filter((e) => e.id !== id));
  }, [update]);

  const clearAll = useCallback(() => {
    update(() => []);
  }, [update]);

  return { events, addEvent, removeEvent, clearAll };
}
