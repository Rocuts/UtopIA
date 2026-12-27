/**
 * Convierte las alertas en la lista de pendientes del inicio: lo que hay que
 * corregir primero y luego los vencimientos, del más cercano al más lejano.
 */
import type { Alert } from './types';

export type PendingGroupKey = 'fix' | 'week' | 'month' | 'later';

export interface PendingItem {
  id: string;
  title: string;
  detail: string;
  href: string;
  /** Primera y última fecha (YYYY-MM-DD) que aplican; iguales si se conoce el NIT. */
  from: string | null;
  to: string | null;
  /** Días calendario hasta `from`; negativo si ya pasó. */
  days: number | null;
}

export type PendingGroups = Record<PendingGroupKey, PendingItem[]>;

const AREA_HREF: Record<Alert['area'], string> = {
  escudo: '/workspace/escudo',
  valor: '/workspace/valor',
  verdad: '/workspace/verdad',
  futuro: '/workspace/futuro',
  global: '/workspace/escudo',
};

/** Días entre dos fechas civiles, sin horas ni zonas de por medio. */
export function daysBetween(today: string, date: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** Fecha de hoy en Colombia, YYYY-MM-DD. */
export function todayInColombia(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(now);
}

export function groupPending(alerts: readonly Alert[], today = todayInColombia()): PendingGroups {
  const groups: PendingGroups = { fix: [], week: [], month: [], later: [] };
  // Sin NIT llegan las diez fechas de cada obligación: se juntan en un renglón
  // con el rango, en vez de repetir la obligación diez veces.
  const due = new Map<string, PendingItem>();

  for (const alert of alerts) {
    const d = alert.deadline;
    if (!d) {
      groups.fix.push({
        id: alert.id,
        title: alert.title,
        detail: alert.description,
        href: alert.actionHref ?? AREA_HREF[alert.area],
        from: null,
        to: null,
        days: null,
      });
      continue;
    }
    const key = `${d.obligation}|${d.period}`;
    const seen = due.get(key);
    if (!seen) {
      due.set(key, {
        id: key,
        title: d.obligation,
        detail: d.period,
        href: AREA_HREF[alert.area],
        from: d.dueDate,
        to: d.dueDate,
        days: daysBetween(today, d.dueDate),
      });
      continue;
    }
    if (d.dueDate < seen.from!) {
      seen.from = d.dueDate;
      seen.days = daysBetween(today, d.dueDate);
    }
    if (d.dueDate > seen.to!) seen.to = d.dueDate;
  }

  for (const item of [...due.values()].sort((a, b) => a.from!.localeCompare(b.from!))) {
    groups[item.days! <= 7 ? 'week' : item.days! <= 30 ? 'month' : 'later'].push(item);
  }
  return groups;
}
