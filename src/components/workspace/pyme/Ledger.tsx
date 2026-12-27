'use client';

/**
 * Movimientos confirmados del libro, con filtro por mes y tipo, búsqueda y
 * páginas de 100. Los totales suman lo que está en pantalla.
 */
import { useCallback, useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { fechaBogota } from '@/data/calendars/vigencia';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import {
  CAMPO,
  Cargando,
  ErrorDeCarga,
  ETIQUETA,
  ENLACE_SUELTO,
  Opciones,
  fechaCivil,
  mayuscula,
  moneda,
  nombreMes,
  type Idioma,
} from './ui';
import type { PymeEntry, PymeEntryKind } from './types';

const PAGE_SIZE = 100;

/** «Todos» y los últimos 12 meses. */
function buildMonthOptions(idioma: Idioma, todos: string): { value: string; label: string }[] {
  const [anio, mes] = fechaBogota().split('-').map(Number);
  return [
    { value: 'all', label: todos },
    ...Array.from({ length: 12 }, (_, i) => {
      const d = new Date(Date.UTC(anio, mes - 1 - i, 1));
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth() + 1;
      return { value: `${y}-${String(m).padStart(2, '0')}`, label: mayuscula(nombreMes(y, m, idioma)) };
    }),
  ];
}

/**
 * Mes 'YYYY-MM' como rango [from, to): el servidor filtra con `<` en `to`, así
 * que apunta al primer día del mes siguiente para no perder el último día.
 */
function monthBounds(monthVal: string): { from: string; to: string } | null {
  if (monthVal === 'all') return null;
  const [y, m] = monthVal.split('-').map(Number);
  return { from: `${monthVal}-01`, to: new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10) };
}

const NO_ENTRIES: PymeEntry[] = [];

interface LedgerQuery {
  bookId: string;
  month: string;
  kind: 'all' | PymeEntryKind;
}

interface LedgerPages {
  /** Consulta a la que pertenecen los movimientos. */
  key: string;
  entries: PymeEntry[];
  hasMore: boolean;
}

const ledgerQueryKey = (q: LedgerQuery) => JSON.stringify([q.bookId, q.month, q.kind]);

async function fetchLedgerPage(
  query: LedgerQuery,
  offset: number,
  signal?: AbortSignal,
): Promise<PymeEntry[]> {
  const params = new URLSearchParams({
    bookId: query.bookId,
    status: 'confirmed',
    limit: String(PAGE_SIZE),
    offset: String(offset),
  });
  if (query.kind !== 'all') params.set('kind', query.kind);
  const bounds = monthBounds(query.month);
  if (bounds) {
    params.set('fromDate', bounds.from);
    params.set('toDate', bounds.to);
  }
  const res = await fetch(`/api/pyme/entries?${params.toString()}`, { signal });
  const json = (await res.json()) as { ok: boolean; entries?: PymeEntry[] };
  if (!res.ok || !json.ok || !json.entries) throw new Error('load_failed');
  return json.entries;
}

export function Ledger({ bookId, currency }: { bookId: string; currency: string }) {
  const { t, language } = useLanguage();
  const tt = t.pyme.ledger;
  const id = useId();

  const monthOptions = useMemo(() => buildMonthOptions(language, tt.all_months), [language, tt.all_months]);
  const [month, setMonth] = useState('all');
  const [kind, setKind] = useState<'all' | PymeEntryKind>('all');
  const [search, setSearch] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);

  const load = useCallback(
    async (signal: AbortSignal): Promise<LedgerPages> => {
      const query = { bookId, month, kind };
      const entries = await fetchLedgerPage(query, 0, signal);
      return { key: ledgerQueryKey(query), entries, hasMore: entries.length === PAGE_SIZE };
    },
    [bookId, month, kind],
  );
  const { data, loading, error, reload, setData } = useAsyncResource(load);
  const entries = data?.entries ?? NO_ENTRIES;

  // La búsqueda filtra lo ya cargado; no viaja a la API.
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? entries.filter((e) => (e.description ?? '').toLowerCase().includes(q)) : entries;
  }, [entries, search]);

  const totals = useMemo(() => {
    const suma = (k: PymeEntryKind) =>
      filtered.reduce((s, e) => (e.kind === k ? s + (Number(e.amount) || 0) : s), 0);
    const ingresos = suma('ingreso');
    const egresos = suma('egreso');
    return { ingresos, egresos, margen: ingresos - egresos };
  }, [filtered]);

  const loadMore = async () => {
    const query: LedgerQuery = { bookId, month, kind };
    const key = ledgerQueryKey(query);
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const page = await fetchLedgerPage(query, entries.length);
      // Si entre tanto cambió el filtro, esta página ya no es de esta lista.
      setData((prev) =>
        prev?.key === key
          ? { key, entries: [...prev.entries, ...page], hasMore: page.length === PAGE_SIZE }
          : prev,
      );
    } catch {
      setMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const cifra = (n: number) => moneda(n, currency, language);
  const listo = !loading && error === null;

  return (
    <div>
      <div className="grid gap-5 md:grid-cols-[14rem_auto_minmax(0,1fr)] md:items-end">
        <div>
          <label htmlFor={`${id}-mes`} className={ETIQUETA}>{tt.filter_month}</label>
          <select id={`${id}-mes`} value={month} onChange={(e) => setMonth(e.target.value)} className={CAMPO}>
            {monthOptions.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        <Opciones
          etiqueta={tt.filter_kind}
          valor={kind}
          onChange={setKind}
          opciones={[
            { valor: 'all', texto: tt.filter_kind_all },
            { valor: 'ingreso', texto: tt.total_ingresos },
            { valor: 'egreso', texto: tt.total_egresos },
          ]}
        />
        <div>
          <label htmlFor={`${id}-buscar`} className={ETIQUETA}>{tt.search}</label>
          <input
            id={`${id}-buscar`}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={CAMPO}
          />
        </div>
      </div>

      {loading && <Cargando filas={6} />}
      {!loading && error !== null && (
        <ErrorDeCarga className="mt-6" idioma={language} onReintentar={() => void reload()}>
          {tt.load_error}
        </ErrorDeCarga>
      )}
      {listo && filtered.length === 0 && <p className="mt-6 text-lg text-n-700">{tt.empty}</p>}
      {listo && filtered.length > 0 && (
        <>
          <table className="tabla mt-6">
            <thead>
              <tr>
                <th scope="col" className="w-24 sm:w-32">{tt.col_date}</th>
                <th scope="col">{tt.col_description}</th>
                <th scope="col" className="hidden md:table-cell">{tt.col_category}</th>
                <th scope="col" className="hidden md:table-cell">{tt.col_kind}</th>
                <th scope="col" className="cifra">{tt.col_amount}</th>
              </tr>
            </thead>
            <tbody className="text-md">
              {filtered.map((e) => {
                const tipo = e.kind === 'ingreso' ? t.pyme.review.ingreso : t.pyme.review.egreso;
                return (
                  <tr key={e.id}>
                    <td className="text-n-700">
                      {fechaCivil(e.entryDate, language, { day: 'numeric', month: 'short', year: 'numeric' })}
                    </td>
                    <th scope="row">
                      <span className="break-words">{e.description}</span>
                      <span className="mt-0.5 block text-n-700 md:hidden">
                        {tipo}
                        {e.category && `, ${e.category}`}
                      </span>
                    </th>
                    <td className="hidden text-n-700 md:table-cell">{e.category ?? tt.no_category}</td>
                    <td className="hidden text-n-700 md:table-cell">{tipo}</td>
                    <td className="cifra">{cifra(Number(e.amount))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <h2 className="mt-8 font-heading text-lg text-n-1000">{tt.totals_shown}</h2>
          <table className="tabla mt-1 max-w-sm">
            <tbody className="text-md">
              <tr><th scope="row">{tt.total_ingresos}</th><td className="cifra">{cifra(totals.ingresos)}</td></tr>
              <tr><th scope="row">{tt.total_egresos}</th><td className="cifra">{cifra(totals.egresos)}</td></tr>
              <tr className="total"><th scope="row">{tt.margin}</th><td className="cifra">{cifra(totals.margen)}</td></tr>
            </tbody>
          </table>
        </>
      )}

      {moreFailed && <p role="alert" className="mt-5 text-md text-danger">{tt.load_error}</p>}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        {listo && data?.hasMore && (
          <Button variant="secondary" size="lg" loading={loadingMore} onClick={() => void loadMore()}>
            {tt.load_more}
          </Button>
        )}
        <a href={`/api/pyme/books/${bookId}/export.xlsx`} download className={ENLACE_SUELTO}>
          {tt.export_excel}
        </a>
      </div>
    </div>
  );
}
