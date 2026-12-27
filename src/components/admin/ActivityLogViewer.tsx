'use client';

/**
 * ActivityLogViewer — visor unificado de actividad del sistema.
 *
 * Consume GET /api/admin/activity (feed unificado: system_activity_log +
 * agent_telemetry + notification_log + tax_engine_audits) con el token admin
 * en el header. Filtros por ventana, nivel, categoría, origen y texto, tabla
 * con detalle por fila y paginación.
 */

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CAMPO, ENLACE, ETIQUETA, FOCO } from '@/components/privacy/estilos';
import { Button } from '@/components/ui/Button';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useVisibleInterval } from '@/hooks/useVisibleInterval';

// ── Tipos (espejo de la respuesta del endpoint) ────────────────────────────

type Level = 'debug' | 'info' | 'warn' | 'error';
type Source = 'activity' | 'agent' | 'notification' | 'tax';

interface ActivityEvent {
  id: string;
  source: Source;
  ts: string;
  category: string;
  action: string;
  level: Level;
  message: string;
  workspaceId: string | null;
  durationMs: number | null;
  metadata: Record<string, unknown> | null;
}

interface ActivityResponse {
  events: ActivityEvent[];
  total: number;
  windowHours: number;
  stats: { byLevel: Record<string, number>; byCategory: Record<string, number> };
  sourcesQueried: Source[];
  page: { limit: number; offset: number; hasMore: boolean };
  availableSources: Source[];
  availableLevels: Level[];
}

// ── Constantes de UI ────────────────────────────────────────────────────────

const WINDOWS: { label: string; hours: number }[] = [
  { label: 'Última hora', hours: 1 },
  { label: 'Últimas 6 horas', hours: 6 },
  { label: 'Últimas 24 horas', hours: 24 },
  { label: 'Últimos 7 días', hours: 168 },
  { label: 'Últimos 30 días', hours: 720 },
];

const LEVEL: Record<Level, { label: string; cls: string }> = {
  error: { label: 'Error', cls: 'font-semibold text-danger' },
  warn: { label: 'Aviso', cls: 'font-semibold text-n-1000' },
  info: { label: 'Información', cls: 'text-n-700' },
  debug: { label: 'Depuración', cls: 'text-n-700' },
};

const SOURCE_LABEL: Record<Source, string> = {
  activity: 'Sistema',
  agent: 'Análisis con IA',
  notification: 'Notificaciones',
  tax: 'Motor tributario',
};

const CATEGORY_LABEL: Record<string, string> = {
  api: 'API',
  agent: 'Análisis con IA',
  financial: 'Financiero',
  accounting: 'Contabilidad',
  tax: 'Tributario',
  erp: 'ERP',
  notification: 'Notificaciones',
  auth: 'Acceso',
  security: 'Seguridad',
  system: 'Sistema',
};

const PAGE_SIZE = 100;
const AUTO_REFRESH_MS = 15_000;

// ── Helpers ─────────────────────────────────────────────────────────────────

function fmtAbsolute(ts: string): string {
  try {
    return new Date(ts).toLocaleString('es-CO', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return ts;
  }
}

function fmtDuration(ms: number | null): string {
  if (ms == null) return 'N/D';
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} s`;
}

function toggle<T>(arr: T[], v: T): T[] {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}

// ── Componente principal ─────────────────────────────────────────────────────

export function ActivityLogViewer({
  token,
  onLogout,
}: {
  token: string;
  onLogout: () => void;
}) {
  const [hours, setHours] = useState(24);
  const [levels, setLevels] = useState<Level[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [page, setPage] = useState(0);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [expanded, setExpanded] = useState<string | null>(null);

  // Debounce de la búsqueda libre.
  useEffect(() => {
    const id = setTimeout(() => setDebouncedQ(q), 350);
    return () => clearTimeout(id);
  }, [q]);

  // Al cambiar cualquier filtro se vuelve a la primera página. Ajuste durante el
  // render (no en un efecto): así no se pide antes la página vieja.
  const filterKey = JSON.stringify([hours, levels, categories, sources, debouncedQ]);
  const [pageFilterKey, setPageFilterKey] = useState(filterKey);
  if (pageFilterKey !== filterKey) {
    setPageFilterKey(filterKey);
    setPage(0);
  }

  const queryString = useMemo(() => {
    const p = new URLSearchParams();
    p.set('hours', String(hours));
    p.set('limit', String(PAGE_SIZE));
    p.set('offset', String(page * PAGE_SIZE));
    if (levels.length) p.set('levels', levels.join(','));
    if (categories.length) p.set('categories', categories.join(','));
    if (sources.length) p.set('sources', sources.join(','));
    if (debouncedQ.trim()) p.set('q', debouncedQ.trim());
    return p.toString();
  }, [hours, page, levels, categories, sources, debouncedQ]);

  const load = useCallback(
    async (signal: AbortSignal): Promise<ActivityResponse | undefined> => {
      const res = await fetch(`/api/admin/activity?${queryString}`, {
        headers: { 'x-admin-token': token },
        cache: 'no-store',
        signal,
      });
      if (res.status === 401) {
        onLogout();
        return undefined;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.detail || body?.error || `HTTP ${res.status}`);
      }
      return (await res.json()) as ActivityResponse;
    },
    [queryString, token, onLogout],
  );
  const { data, loading, error: loadError, reload } = useAsyncResource(load);
  const error = loadError
    ? loadError instanceof Error
      ? loadError.message
      : 'Error desconocido'
    : null;

  // Auto-refresh sólo en la primera página (no interrumpe la paginación).
  const refreshSilently = useCallback(() => void reload({ silent: true }), [reload]);
  useVisibleInterval(refreshSilently, autoRefresh && page === 0 ? AUTO_REFRESH_MS : null);

  const events = data?.events ?? [];
  const total = data?.total ?? 0;
  const hasMore = data?.page.hasMore ?? false;
  const from = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const to = page * PAGE_SIZE + events.length;

  const knownCategories = useMemo(() => {
    const set = new Set<string>(Object.keys(CATEGORY_LABEL));
    if (data) Object.keys(data.stats.byCategory).forEach((c) => set.add(c));
    return Array.from(set);
  }, [data]);

  const byLevel = data?.stats.byLevel;

  return (
    <main className="min-h-screen bg-n-0 px-5 pt-8 pb-20 text-sm text-n-800 md:px-9">
      <div className="mx-auto max-w-[1240px]">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <h1 className="font-heading text-4xl leading-tight text-n-1000">Registro de actividad</h1>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/admin/privacidad" className={`mr-3 inline-flex min-h-10 items-center ${ENLACE}`}>
              Solicitudes de datos personales
            </Link>
            <Button variant="secondary" loading={loading} onClick={() => void reload()}>
              Actualizar
            </Button>
            <Button variant="ghost" onClick={onLogout}>Salir</Button>
          </div>
        </div>
        {data && byLevel && (
          <p className="mt-3 text-md text-n-700">
            {total.toLocaleString('es-CO')} eventos con estos filtros: {(byLevel.error ?? 0).toLocaleString('es-CO')}{' '}
            de error, {(byLevel.warn ?? 0).toLocaleString('es-CO')} de aviso y{' '}
            {(byLevel.info ?? 0).toLocaleString('es-CO')} informativos.
          </p>
        )}

        <div className="mt-8 flex flex-wrap items-end gap-x-6 gap-y-4 border-t border-n-900 pt-5">
          <div className="w-full sm:w-80">
            <label htmlFor="admin-buscar" className={ETIQUETA}>Buscar en el mensaje, la acción o la categoría</label>
            <input
              id="admin-buscar"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className={`${CAMPO} mt-2 h-10`}
            />
          </div>
          <div>
            <label htmlFor="admin-ventana" className={ETIQUETA}>Periodo</label>
            <select
              id="admin-ventana"
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
              className={`${CAMPO} mt-2 h-10`}
            >
              {WINDOWS.map((w) => (
                <option key={w.hours} value={w.hours}>{w.label}</option>
              ))}
            </select>
          </div>
          <Check
            label="Actualizar cada 15 segundos (sólo en la primera página)"
            checked={autoRefresh}
            onChange={() => setAutoRefresh((v) => !v)}
          />
        </div>

        <div className="mt-5 grid gap-x-10 gap-y-4 lg:grid-cols-[max-content_minmax(0,1fr)]">
          <Filter
            legend="Nivel"
            options={(Object.keys(LEVEL) as Level[]).map((lv) => [lv, LEVEL[lv].label])}
            selected={levels}
            onToggle={(v) => setLevels((p) => toggle(p, v))}
          />
          <Filter
            legend="Origen"
            options={(Object.keys(SOURCE_LABEL) as Source[]).map((s) => [s, SOURCE_LABEL[s]])}
            selected={sources}
            onToggle={(v) => setSources((p) => toggle(p, v))}
          />
          <Filter
            legend="Categoría"
            options={knownCategories.map((c) => {
              const n = data?.stats.byCategory[c];
              return [c, `${CATEGORY_LABEL[c] ?? c}${n ? ` (${n.toLocaleString('es-CO')})` : ''}`];
            })}
            selected={categories}
            onToggle={(v) => setCategories((p) => toggle(p, v))}
          />
        </div>

        <div className="mt-8">
          {error ? (
            <p role="alert" className="rounded-md bg-notice px-4 py-3 text-n-1000">
              No se pudo consultar el registro. {error}
            </p>
          ) : loading && !data ? (
            <p role="status" className="text-n-700">Consultando el registro…</p>
          ) : events.length === 0 ? (
            <p role="status" className="max-w-[70ch] text-n-700">
              No hay eventos con estos filtros. Amplíe el periodo o quite alguno: el registro se llena a medida que se
              usa la plataforma.
            </p>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="tabla min-w-[820px]">
                <thead>
                  <tr>
                    <th scope="col">Hora</th>
                    <th scope="col">Nivel</th>
                    <th scope="col">Categoría</th>
                    <th scope="col">Evento</th>
                    <th scope="col" className="cifra">Duración</th>
                    <th scope="col"><span className="sr-only">Detalle</span></th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((ev) => (
                    <LogRow
                      key={ev.id}
                      ev={ev}
                      open={expanded === ev.id}
                      onToggle={() => setExpanded((cur) => (cur === ev.id ? null : ev.id))}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {events.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-n-700">
            <p>
              Del {from.toLocaleString('es-CO')} al {to.toLocaleString('es-CO')}, de {total.toLocaleString('es-CO')}
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                Anterior
              </Button>
              <Button variant="secondary" disabled={!hasMore} onClick={() => setPage((p) => p + 1)}>
                Siguiente
              </Button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

// ── Subcomponentes ───────────────────────────────────────────────────────────

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return (
    <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm text-n-800">
      <input type="checkbox" checked={checked} onChange={onChange} className={`h-4 w-4 accent-gold-600 ${FOCO}`} />
      {label}
    </label>
  );
}

function Filter<T extends string>({
  legend,
  options,
  selected,
  onToggle,
}: {
  legend: string;
  options: [T, string][];
  selected: T[];
  onToggle: (value: T) => void;
}) {
  return (
    <fieldset className="lg:last:col-span-2">
      <legend className={ETIQUETA}>{legend}</legend>
      <div className="flex flex-wrap gap-x-5">
        {options.map(([value, label]) => (
          <Check key={value} label={label} checked={selected.includes(value)} onChange={() => onToggle(value)} />
        ))}
      </div>
    </fieldset>
  );
}

function LogRow({ ev, open, onToggle }: { ev: ActivityEvent; open: boolean; onToggle: () => void }) {
  const level = LEVEL[ev.level];
  const detail = [
    ['Origen', SOURCE_LABEL[ev.source]],
    ['Identificador', ev.id],
    ['Espacio de trabajo', ev.workspaceId ?? 'N/D'],
  ];
  return (
    <>
      <tr className={open ? 'activa' : undefined}>
        <td className="whitespace-nowrap">{fmtAbsolute(ev.ts)}</td>
        <td className={level.cls}>{level.label}</td>
        <td>{CATEGORY_LABEL[ev.category] ?? ev.category}</td>
        <td className="text-n-1000">
          {ev.message}
          <code className="block font-code text-xs text-n-700">{ev.action}</code>
        </td>
        <td className="cifra">{fmtDuration(ev.durationMs)}</td>
        <td className="cifra">
          <button type="button" aria-expanded={open} onClick={onToggle} className={ENLACE}>
            {open ? 'Cerrar' : 'Ver detalle'}
          </button>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={6}>
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-1">
              {detail.map(([label, value]) => (
                <Fragment key={label}>
                  <dt className="text-n-700">{label}</dt>
                  <dd className="break-all text-n-1000">{value}</dd>
                </Fragment>
              ))}
            </dl>
            {ev.metadata && Object.keys(ev.metadata).length > 0 && (
              <pre
                data-lenis-prevent
                className="mt-3 max-h-64 overflow-auto rounded-md bg-n-50 p-3 font-code text-xs leading-relaxed text-n-800"
              >
                {JSON.stringify(ev.metadata, null, 2)}
              </pre>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
