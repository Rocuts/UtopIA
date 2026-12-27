'use client';

/**
 * Meses anteriores (/workspace/pyme/historico): vendió y gastó en los últimos
 * seis meses, con GET /api/pyme/summary por mes. Un mes que no se pudo leer se
 * dice y deja los totales en N/D; nunca cuenta como cero.
 */
import Link from 'next/link';
import { useCallback } from 'react';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLanguage } from '@/context/LanguageContext';
import { fechaBogota } from '@/data/calendars/vigencia';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import type { Dictionary } from '@/lib/i18n/dictionaries';
import { PymeSubpageShell } from '@/components/workspace/pyme/PymeSubpageShell';
import { fetchSummary, usePymeBook } from '@/components/workspace/pyme/usePymeData';
import {
  Cargando,
  ENLACE_PRIMARIO,
  ErrorDeCarga,
  cop,
  mayuscula,
  nombreMes,
} from '@/components/workspace/pyme/ui';

export type HistoricoLabels = Dictionary['pyme']['historico'];

export interface MonthData {
  label: string;
  ingresos: number;
  egresos: number;
  margen: number;
  loading: boolean;
  error: boolean;
}

const MESES = 6;

/** Los últimos seis meses en Colombia, del más antiguo al actual. */
function ultimosMeses(): { year: number; month: number }[] {
  const [anio, mes] = fechaBogota().split('-').map(Number);
  return Array.from({ length: MESES }, (_, i) => {
    const d = new Date(Date.UTC(anio, mes - MESES + i, 1));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
  });
}

export function MiHistoricoView() {
  const { t, language } = useLanguage();
  const labels = t.pyme.historico;
  const { book, loading: bookLoading, failed, reload: reloadBook } = usePymeBook();
  const bookId = book?.id ?? null;

  const load = useCallback(
    (signal: AbortSignal) =>
      Promise.all(
        ultimosMeses().map(({ year, month }) =>
          fetchSummary(bookId!, year, month, signal).then(
            (s) => s.totals,
            () => null,
          ),
        ),
      ),
    [bookId],
  );
  const { data, loading: monthsLoading, reload } = useAsyncResource(bookId ? load : null);

  const months: MonthData[] = ultimosMeses().map(({ year, month }, i) => {
    const totals = data?.[i];
    return {
      label: mayuscula(nombreMes(year, month, language)),
      ingresos: totals?.ingresos ?? 0,
      egresos: totals?.egresos ?? 0,
      margen: totals?.margen ?? 0,
      loading: monthsLoading,
      error: !monthsLoading && !totals,
    };
  });
  const faltanMeses = months.some((m) => m.error);
  const suma = (k: 'ingresos' | 'egresos' | 'margen') =>
    monthsLoading || faltanMeses ? null : months.reduce((s, m) => s + m[k], 0);

  return (
    <PymeSubpageShell>
      <SectionHeader
        titleAs="h1"
        title={labels.title}
        subtitle={bookLoading || failed ? undefined : book ? labels.ultimos6 : labels.sinLibro}
      />
      {bookLoading ? (
        <Cargando filas={6} />
      ) : failed ? (
        <ErrorDeCarga className="mt-6" idioma={language} onReintentar={() => void reloadBook()}>
          {labels.errorLibro}
        </ErrorDeCarga>
      ) : !book ? (
        <Link href="/workspace/pyme/libros" className={`${ENLACE_PRIMARIO} mt-6 w-full sm:w-auto`}>
          {labels.crearLibro}
        </Link>
      ) : (
        <>
          {!monthsLoading && faltanMeses && (
            <ErrorDeCarga className="mt-6" idioma={language} onReintentar={() => void reload()}>
              {labels.faltanMeses}
            </ErrorDeCarga>
          )}
          {!monthsLoading && <Barras months={months} labels={labels} />}
          <table className="tabla mt-8 max-w-4xl">
            <thead>
              <tr>
                <th scope="col">{labels.mes}</th>
                <th scope="col" className="cifra hidden sm:table-cell">{labels.ingresos}</th>
                <th scope="col" className="cifra hidden sm:table-cell">{labels.egresos}</th>
                <th scope="col" className="cifra">{labels.margen}</th>
              </tr>
            </thead>
            <tbody className="text-md">
              {[...months].reverse().map((m) => (
                <MonthRow key={m.label} data={m} labels={labels} />
              ))}
              <tr className="total">
                <th scope="row">
                  {labels.total}
                  <DetalleMovil ingresos={suma('ingresos')} egresos={suma('egresos')} labels={labels} />
                </th>
                <td className="cifra hidden sm:table-cell">{cop(suma('ingresos'), language)}</td>
                <td className="cifra hidden sm:table-cell">{cop(suma('egresos'), language)}</td>
                <td className="cifra">{cop(suma('margen'), language)}</td>
              </tr>
            </tbody>
          </table>
        </>
      )}
    </PymeSubpageShell>
  );
}

/** En el celular, ventas y gastos van bajo el mes en vez de en columnas. */
function DetalleMovil({
  ingresos,
  egresos,
  labels,
}: {
  ingresos: number | null;
  egresos: number | null;
  labels: HistoricoLabels;
}) {
  const idioma = labels.locale === 'en-US' ? 'en' : 'es';
  return (
    <span className="mt-0.5 block font-normal text-n-700 sm:hidden">
      <span className="block">{labels.ingresos}: {cop(ingresos, idioma)}</span>
      <span className="block">{labels.egresos}: {cop(egresos, idioma)}</span>
    </span>
  );
}

function Barras({ months, labels }: { months: MonthData[]; labels: HistoricoLabels }) {
  const max = Math.max(...months.flatMap((m) => [m.ingresos, m.egresos]));
  if (max <= 0) return null;
  const alto = (v: number) => ({ height: `${(v / max) * 100}%` });
  return (
    <figure className="mt-8 max-w-4xl">
      <figcaption className="flex gap-5 text-sm text-n-700">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="h-3 w-3 bg-n-900" /> {labels.ingresos}
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="h-3 w-3 bg-gold-500" /> {labels.egresos}
        </span>
      </figcaption>
      {/* La tabla de abajo trae las mismas cifras. */}
      <div aria-hidden="true" className="mt-4 flex h-40 items-end gap-3 border-b border-n-900 sm:gap-6">
        {months.map((m) => (
          <div key={m.label} className="flex h-full flex-1 items-end justify-center gap-1">
            <div className="w-full max-w-8 bg-n-900" style={alto(m.ingresos)} />
            <div className="w-full max-w-8 bg-gold-500" style={alto(m.egresos)} />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="mt-1.5 flex gap-3 text-center text-xs text-n-700 sm:gap-6">
        {months.map((m) => (
          <span key={m.label} className="flex-1">{m.label.slice(0, 3)}</span>
        ))}
      </div>
    </figure>
  );
}

/**
 * Fila del mes. «Cargando…» y «Sin datos» son texto que se lee: `text-n-600`
 * como mínimo, nunca un nivel de superficie (ICU-08).
 */
export function MonthRow({ data, labels }: { data: MonthData; labels: HistoricoLabels }) {
  const idioma = labels.locale === 'en-US' ? 'en' : 'es';
  if (data.loading || data.error) {
    return (
      <tr>
        <th scope="row">{data.label}</th>
        <td colSpan={3} className="cifra text-n-600">
          {data.loading ? labels.cargando : labels.sinDatos}
        </td>
      </tr>
    );
  }
  return (
    <tr>
      <th scope="row">
        {data.label}
        <DetalleMovil ingresos={data.ingresos} egresos={data.egresos} labels={labels} />
      </th>
      <td className="cifra hidden sm:table-cell">{cop(data.ingresos, idioma)}</td>
      <td className="cifra hidden sm:table-cell">{cop(data.egresos, idioma)}</td>
      <td className="cifra font-semibold text-n-1000">{cop(data.margen, idioma)}</td>
    </tr>
  );
}
