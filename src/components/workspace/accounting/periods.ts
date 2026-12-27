/** Periodos contables en el cliente: tipo, carga y rótulos. */
import { periodMonthLabel } from './period-close';

export type Lang = 'es' | 'en';

export interface AccountingPeriod {
  id: string;
  year: number;
  month: number;
  status: 'open' | 'closed' | 'locked';
  startsAt: string;
  endsAt: string;
  closedAt: string | null;
  closedBy: string | null;
  lockedAt: string | null;
}

/** Periodos del año indicado, o de todos los años si se omite. */
export async function fetchPeriods(year?: number, signal?: AbortSignal): Promise<AccountingPeriod[]> {
  const url = year === undefined ? '/api/accounting/periods' : `/api/accounting/periods?year=${year}`;
  const res = await fetch(url, { cache: 'no-store', signal });
  if (!res.ok) throw new Error('periods_failed');
  const json = (await res.json()) as { periods?: AccountingPeriod[] } | AccountingPeriod[];
  return Array.isArray(json) ? json : (json.periods ?? []);
}

/**
 * El periodo en el que se trabaja: el abierto que contiene la fecha de hoy; si
 * no, el último abierto (el de cierre anual sólo si no hay otro) y, si ninguno
 * está abierto, el último creado. La lista llega en orden cronológico.
 */
export function activePeriodOf(list: AccountingPeriod[], today = new Date()): AccountingPeriod | null {
  const open = list.filter((p) => p.status === 'open');
  const monthly = open.filter((p) => p.month <= 12);
  return (
    monthly.find((p) => p.year === today.getFullYear() && p.month === today.getMonth() + 1) ??
    monthly.at(-1) ??
    open.at(-1) ??
    list.at(-1) ??
    null
  );
}

/** «Junio de 2026»; el 13 es «Cierre anual de 2026». */
export function periodName(p: { year: number; month: number }, lang: Lang): string {
  const month = periodMonthLabel(p.month, lang);
  return lang === 'es' ? `${month} de ${p.year}` : `${month} ${p.year}`;
}

/** Fecha contable. Se guarda en UTC: mostrarla en hora local correría el día. */
export function formatDay(iso: string, lang: Lang): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(lang === 'es' ? 'es-CO' : 'en-US', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}
