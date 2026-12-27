'use client';

/**
 * Datos reales de «Mi negocio». Los hooks nunca inventan: sin libro, sin
 * movimientos o sin calendario, la vista dice qué falta; y un fallo de lectura
 * se distingue de «no hay nada».
 */

import { useEffect, useMemo, useState } from 'react';

import { cargarVencimientos, fechaBogota } from '@/data/calendars/vigencia';
import { useAsyncResource } from '@/hooks/useAsyncResource';

// ─── Tipos ───────────────────────────────────────────────────────────────────

export interface PymeBookLite {
  id: string;
  name: string;
}

export interface PymeEntryLite {
  id: string;
  entryDate: string;
  description: string;
  kind: 'ingreso' | 'egreso';
  amount: number;
  category: string | null;
  uploadId: string | null;
  status: 'draft' | 'confirmed';
}

export interface PymeMonthTotals {
  ingresos: number;
  egresos: number;
  margen: number;
  /** Fracción margen / ingresos; `null` (N/D) si el mes no tiene ingresos. */
  margenPct: number | null;
}

export interface PymeSummaryData {
  totals: PymeMonthTotals;
  previous: { ingresos: number; egresos: number; margen: number } | null;
  entryCount: number;
  /** Ingresos confirmados del año, para el umbral de IVA; `null` si la API no lo trae. */
  yearIngresos: number | null;
}

export interface PymeDeadlineItem {
  obligation: string;
  period: string;
  /** Primera y última fecha del rango de vencimientos (varía por dígito NIT). */
  dueDateMin: string;
  dueDateMax: string;
  /** Días de calendario (hora de Colombia) hasta dueDateMin; negativo si el rango ya empezó. */
  daysUntil: number;
  legalBasis: string;
}

interface NationalDeadlineWire {
  obligation: string;
  period: string;
  nitDigit: number;
  dueDate: string;
  legalBasis: string;
}

// ─── usePymeBook ─────────────────────────────────────────────────────────────

async function fetchFirstBook(signal: AbortSignal): Promise<PymeBookLite | null> {
  const res = await fetch('/api/pyme/books', { signal });
  const json = (await res.json()) as { ok: boolean; books?: PymeBookLite[] };
  if (!res.ok || !json.ok) throw new Error('load_failed');
  return json.books?.[0] ?? null;
}

/** `failed` separa «no se pudo leer» de «todavía no hay libro». */
export function usePymeBook(): {
  book: PymeBookLite | null;
  loading: boolean;
  failed: boolean;
  reload: () => Promise<void>;
} {
  const { data, loading, error, reload } = useAsyncResource(fetchFirstBook);
  return { book: data ?? null, loading, failed: error !== null, reload };
}

// ─── usePymeSummary ──────────────────────────────────────────────────────────

export function usePymeSummary(
  bookId: string | null,
  year: number,
  month: number,
): { summary: PymeSummaryData | null; loading: boolean } {
  const load = useMemo(
    () => (bookId ? (signal: AbortSignal) => fetchSummary(bookId, year, month, signal) : null),
    [bookId, year, month],
  );
  const { data, loading, error } = useAsyncResource(load);
  return { summary: (bookId && error === null ? data : null) ?? null, loading };
}

/** Totales confirmados de un mes. Lanza si la API no responde bien. */
export async function fetchSummary(
  bookId: string,
  year: number,
  month: number,
  signal: AbortSignal,
): Promise<PymeSummaryData> {
  const res = await fetch(`/api/pyme/summary?bookId=${bookId}&year=${year}&month=${month}`, {
    signal,
  });
  const json = (await res.json()) as {
    ok: boolean;
    summary?: Omit<PymeSummaryData, 'yearIngresos'>;
    yearIngresos?: number;
  };
  if (!res.ok || !json.ok || !json.summary) throw new Error('load_failed');
  return { ...json.summary, yearIngresos: json.yearIngresos ?? null };
}

// ─── usePymeEntries ──────────────────────────────────────────────────────────

const NO_ENTRIES: PymeEntryLite[] = [];

/**
 * Movimientos del libro que cumplen `filtro` (parámetros de GET /api/pyme/entries).
 * La API los entrega del más antiguo al más reciente.
 */
export function usePymeEntries(
  bookId: string | null,
  filtro: string,
): { entries: PymeEntryLite[]; loading: boolean; failed: boolean; reload: () => Promise<void> } {
  const load = useMemo(
    () => (bookId ? (signal: AbortSignal) => fetchEntries(bookId, filtro, signal) : null),
    [bookId, filtro],
  );
  const { data, loading, error, reload } = useAsyncResource(load);
  return {
    entries: (bookId && error === null ? data : undefined) ?? NO_ENTRIES,
    loading,
    failed: error !== null,
    reload,
  };
}

async function fetchEntries(
  bookId: string,
  filtro: string,
  signal: AbortSignal,
): Promise<PymeEntryLite[]> {
  const res = await fetch(`/api/pyme/entries?bookId=${bookId}&${filtro}`, { signal });
  const json = (await res.json()) as { ok: boolean; entries?: PymeEntryLite[] };
  if (!res.ok || !json.ok || !json.entries) throw new Error('load_failed');
  return json.entries;
}

// ─── usePymeDeadlines ────────────────────────────────────────────────────────

const MS_PER_DAY = 86_400_000;

/**
 * Vencimientos DIAN del año en curso y, cerca de fin de año, los primeros del
 * siguiente, agrupados por obligación+período. El calendario
 * publica una fecha por dígito de NIT; sin NIT configurado mostramos el rango
 * honesto ("entre el primero y el último vencimiento del grupo").
 */
export function usePymeDeadlines(): {
  upcoming: PymeDeadlineItem[];
  pastCount: number;
  loading: boolean;
} {
  const [upcoming, setUpcoming] = useState<PymeDeadlineItem[]>([]);
  const [pastCount, setPastCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const deadlines = await cargarVencimientos(async (year) => {
          const res = await fetch(`/api/calendar/verified?year=${year}`);
          const json = (await res.json()) as { deadlines?: NationalDeadlineWire[] };
          return json.deadlines ?? [];
        });
        if (cancelled) return;

        const groups = new Map<
          string,
          { obligation: string; period: string; legalBasis: string; dates: number[] }
        >();
        for (const d of deadlines) {
          if (d.dueDate === 'pendiente') continue;
          const ms = Date.parse(d.dueDate);
          if (Number.isNaN(ms)) continue;
          const key = `${d.obligation}::${d.period}`;
          const g = groups.get(key);
          if (g) g.dates.push(ms);
          else
            groups.set(key, {
              obligation: d.obligation,
              period: d.period,
              legalBasis: d.legalBasis,
              dates: [ms],
            });
        }

        // Días de calendario en Colombia: no cambian a las 7 p. m. con la fecha UTC.
        const today = Date.parse(fechaBogota());
        const items: PymeDeadlineItem[] = [];
        let past = 0;
        for (const g of groups.values()) {
          const min = Math.min(...g.dates);
          const max = Math.max(...g.dates);
          if (max < today) {
            past += 1;
            continue;
          }
          items.push({
            obligation: g.obligation,
            period: g.period,
            dueDateMin: new Date(min).toISOString().slice(0, 10),
            dueDateMax: new Date(max).toISOString().slice(0, 10),
            daysUntil: Math.round((min - today) / MS_PER_DAY),
            legalBasis: g.legalBasis,
          });
        }
        items.sort((a, b) => a.dueDateMin.localeCompare(b.dueDateMin));

        setUpcoming(items);
        setPastCount(past);
      } catch {
        if (!cancelled) {
          setUpcoming([]);
          setPastCount(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return { upcoming, pastCount, loading };
}
