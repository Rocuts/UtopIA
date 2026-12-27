'use client';

/**
 * Piezas y formatos comunes de «Mi negocio»: letra un punto más grande que el
 * resto de la aplicación y controles altos, porque se usa desde el celular.
 */
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { formatPesosInteger } from '@/lib/format/cop';
import { cn } from '@/lib/utils';
import type { PymeDeadlineItem } from './usePymeData';

export type Idioma = 'es' | 'en';

// ─── Clases ──────────────────────────────────────────────────────────────────

const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 focus-visible:ring-offset-2 focus-visible:ring-offset-n-0';

export const LINK = cn('rounded-xs font-semibold text-n-1000 underline underline-offset-4', FOCUS);
/** Enlace en su propio renglón, con alto suficiente para el dedo. */
export const ENLACE_SUELTO = cn(LINK, 'inline-flex min-h-10 items-center text-md');

const BOTON = cn(
  'inline-flex min-h-12 items-center justify-center rounded-md px-5 text-md font-semibold transition-colors',
  FOCUS,
);
/** Enlace con aspecto de botón (misma apariencia que `Button`). */
export const ENLACE_PRIMARIO = cn(BOTON, 'bg-n-900 text-n-0 hover:bg-n-1000');
export const ENLACE_SECUNDARIO = cn(BOTON, 'border border-n-400 bg-n-0 text-n-1000 hover:border-n-700');

/** 17px: por debajo de 16px el iPhone amplía la página al tocar el campo. */
export const CAMPO = cn(
  'min-h-12 w-full rounded-md border border-n-400 bg-n-0 px-3 text-lg text-n-1000 placeholder:text-n-500',
  'focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500',
  'disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-danger',
);
export const ETIQUETA = 'mb-1.5 block text-md font-semibold text-n-1000';

// ─── Formatos ────────────────────────────────────────────────────────────────

export const localeDe = (idioma: Idioma) => (idioma === 'es' ? 'es-CO' : 'en-US');

/** Pesos sin decimales, negativos entre paréntesis. Un dato ausente es N/D, nunca cero. */
export function cop(n: number | null | undefined, idioma: Idioma = 'es'): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return idioma === 'es' ? 'N/D' : 'N/A';
  const r = Math.round(n);
  const pesos = `$${formatPesosInteger(Math.abs(r))}`;
  return r < 0 ? `(${pesos})` : pesos;
}

/** Igual que `cop`, en la moneda del libro. */
export function moneda(n: number, codigo: string, idioma: Idioma): string {
  return codigo === 'COP' ? cop(n, idioma) : `${codigo} ${cop(n, idioma).replace('$', '')}`;
}

/**
 * Fecha civil. Las fechas viajan como `YYYY-MM-DD` o medianoche UTC: se leen en
 * UTC para que en Colombia no salga el día anterior.
 */
export function fechaCivil(
  iso: string,
  idioma: Idioma,
  opciones: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' },
): string {
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(localeDe(idioma), { ...opciones, timeZone: 'UTC' })
    .format(d)
    .replace(/(?<=\d) de |(?<=\p{L}) de (?=\d)/gu, ' ');
}

/** «diciembre de 2026», o «diciembre» sin el año. */
export function nombreMes(anio: number, mes: number, idioma: Idioma, conAnio = true): string {
  return new Intl.DateTimeFormat(localeDe(idioma), {
    month: 'long',
    ...(conAnio && { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(anio, mes - 1, 1)));
}

export const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** El calendario da un rango: la fecha exacta depende del último dígito del NIT. */
export function rangoFechas(d: PymeDeadlineItem, idioma: Idioma): string {
  const desde = fechaCivil(d.dueDateMin, idioma);
  if (d.dueDateMin === d.dueDateMax) return desde;
  const hasta = fechaCivil(d.dueDateMax, idioma);
  if (idioma === 'en') return `${desde} – ${hasta}`;
  return d.dueDateMin.slice(0, 7) === d.dueDateMax.slice(0, 7)
    ? `${Number(d.dueDateMin.slice(8))} a ${hasta}`
    : `${desde} a ${hasta}`;
}

export function faltan(dias: number, idioma: Idioma): string {
  const es = idioma === 'es';
  if (dias < 0) return es ? 'En curso' : 'Under way';
  if (dias === 0) return es ? 'Hoy' : 'Today';
  if (dias === 1) return es ? 'Mañana' : 'Tomorrow';
  return es ? `${dias} días` : `${dias} days`;
}

// ─── Piezas ──────────────────────────────────────────────────────────────────

/** Opciones excluyentes en una fila (filtros, venta o gasto, año). */
export function Opciones<T extends string | number>({
  etiqueta,
  opciones,
  valor,
  onChange,
  ancho = false,
}: {
  etiqueta: string;
  opciones: readonly { valor: T; texto: string }[];
  valor: T | null;
  onChange: (v: T) => void;
  /** Reparte el ancho disponible entre las opciones. */
  ancho?: boolean;
}) {
  return (
    <div role="group" aria-label={etiqueta} className={cn('flex', !ancho && 'w-fit max-w-full')}>
      {opciones.map((o) => {
        const on = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.valor)}
            className={cn(
              '-ml-px min-h-11 border px-4 text-md transition-colors first:ml-0 first:rounded-l-md last:rounded-r-md focus-visible:relative focus-visible:z-10',
              FOCUS,
              ancho && 'flex-1',
              on
                ? 'relative border-n-900 bg-selected font-semibold text-n-1000'
                : 'border-n-400 bg-n-0 text-n-700 hover:text-n-1000',
            )}
          >
            {o.texto}
          </button>
        );
      })}
    </div>
  );
}

/** Lo que hay que atender: qué pasa y cómo se resuelve. */
export function Aviso({
  children,
  accion,
  rol,
  className,
}: {
  children: ReactNode;
  accion?: ReactNode;
  rol?: 'alert' | 'status';
  className?: string;
}) {
  return (
    <div role={rol} className={cn('max-w-2xl rounded-md bg-notice px-4 py-3 text-md leading-normal text-n-1000', className)}>
      {children}
      {accion && <div className="mt-3">{accion}</div>}
    </div>
  );
}

export function ErrorDeCarga({
  children,
  onReintentar,
  idioma,
  className,
}: {
  children: ReactNode;
  onReintentar: () => void;
  idioma: Idioma;
  className?: string;
}) {
  return (
    <Aviso
      rol="alert"
      className={className}
      accion={
        <Button variant="secondary" onClick={onReintentar}>
          {idioma === 'es' ? 'Reintentar' : 'Retry'}
        </Button>
      }
    >
      {children}
    </Aviso>
  );
}

export function Cargando({ filas = 4 }: { filas?: number }) {
  return (
    <div aria-hidden="true" className="mt-4 space-y-3">
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} className="h-10 animate-pulse rounded-xs bg-n-100 motion-reduce:animate-none" />
      ))}
    </div>
  );
}

/** Vencimientos: qué, cuándo y cuánto falta. */
export function TablaVencimientos({
  filas,
  idioma,
  conBaseLegal = false,
}: {
  filas: PymeDeadlineItem[];
  idioma: Idioma;
  conBaseLegal?: boolean;
}) {
  const es = idioma === 'es';
  return (
    <table className="tabla mt-2">
      <thead className="sr-only">
        <tr>
          <th scope="col">{es ? 'Fecha' : 'Date'}</th>
          <th scope="col">{es ? 'Obligación' : 'Obligation'}</th>
          <th scope="col">{es ? 'Faltan' : 'Time left'}</th>
        </tr>
      </thead>
      <tbody className="text-md">
        {filas.map((d) => (
          <tr key={`${d.obligation}-${d.period}`}>
            <td className="hidden w-36 whitespace-nowrap text-n-700 sm:table-cell">{rangoFechas(d, idioma)}</td>
            <th scope="row">
              <span className="font-semibold">{d.obligation}</span>
              <span className="mt-0.5 block text-n-700">{d.period}</span>
              <span className="block text-n-700 sm:hidden">{rangoFechas(d, idioma)}</span>
              {conBaseLegal && <span className="mt-0.5 block text-xs text-n-600">{d.legalBasis}</span>}
            </th>
            <td className={cn('cifra w-24', d.daysUntil <= 15 ? 'font-semibold text-danger' : 'text-n-700')}>
              {faltan(d.daysUntil, idioma)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
