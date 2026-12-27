'use client';

/**
 * Ventas y gastos del mes (/workspace/pyme/libro): totales confirmados,
 * movimientos del más reciente al más antiguo y lo leído de fotos que falta
 * revisar.
 */
import Link from 'next/link';
import { useState } from 'react';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLanguage } from '@/context/LanguageContext';
import { fechaBogota } from '@/data/calendars/vigencia';
import { PymeSubpageShell } from '@/components/workspace/pyme/PymeSubpageShell';
import { usePymeBook, usePymeEntries, usePymeSummary } from '@/components/workspace/pyme/usePymeData';
import {
  Aviso,
  Cargando,
  ENLACE_PRIMARIO,
  ErrorDeCarga,
  ENLACE_SUELTO,
  Opciones,
  cop,
  fechaCivil,
  nombreMes,
} from '@/components/workspace/pyme/ui';
import type { PymeEntryKind } from './types';

/** Máximo que entrega GET /api/pyme/entries en una consulta. */
const MAXIMO = 500;

export function MiLibroView() {
  const { language } = useLanguage();
  const es = language === 'es';
  const [filtro, setFiltro] = useState<'todos' | PymeEntryKind>('todos');

  const [anio, mes] = fechaBogota().split('-').map(Number);
  const desde = `${anio}-${String(mes).padStart(2, '0')}-01`;
  const hasta = new Date(Date.UTC(anio, mes, 1)).toISOString().slice(0, 10); // exclusivo

  const { book, loading: bookLoading, failed, reload } = usePymeBook();
  const bookId = book?.id ?? null;
  const { summary, loading: summaryLoading } = usePymeSummary(bookId, anio, mes);
  const mov = usePymeEntries(bookId, `status=confirmed&fromDate=${desde}&toDate=${hasta}&limit=${MAXIMO}`);
  const { entries: borradores } = usePymeEntries(bookId, `status=draft&limit=${MAXIMO}`);

  const visibles = mov.entries.filter((e) => filtro === 'todos' || e.kind === filtro).reverse();
  const totals = summary?.totals;
  const titulo = es ? 'Ventas y gastos' : 'Sales and expenses';

  if (!book) {
    return (
      <PymeSubpageShell>
        <SectionHeader
          titleAs="h1"
          title={titulo}
          subtitle={
            bookLoading || failed
              ? undefined
              : es
                ? 'Todavía no tiene un libro. Créelo para empezar a anotar lo que vende y lo que gasta.'
                : 'You do not have a book yet. Create one to start recording what you sell and spend.'
          }
        />
        {bookLoading ? (
          <Cargando filas={6} />
        ) : failed ? (
          <ErrorDeCarga className="mt-6" idioma={language} onReintentar={() => void reload()}>
            {es
              ? 'No pudimos leer su libro. Revise la conexión e intente de nuevo.'
              : 'We could not read your book. Check the connection and try again.'}
          </ErrorDeCarga>
        ) : (
          <Link href="/workspace/pyme/libros" className={`${ENLACE_PRIMARIO} mt-6 w-full sm:w-auto`}>
            {es ? 'Crear mi libro' : 'Create my book'}
          </Link>
        )}
      </PymeSubpageShell>
    );
  }

  const cifras = [
    [es ? 'Vendió' : 'Sold', totals?.ingresos],
    [es ? 'Gastó' : 'Spent', totals?.egresos],
    [es ? 'Le quedó' : 'Left over', totals?.margen],
  ] as const;

  return (
    <PymeSubpageShell>
      <SectionHeader
        titleAs="h1"
        title={titulo}
        subtitle={es ? `Movimientos de ${nombreMes(anio, mes, language)}.` : `Entries for ${nombreMes(anio, mes, language)}.`}
        actions={
          <Link href={`/workspace/pyme/${book.id}/subir`} className={ENLACE_PRIMARIO}>
            {es ? 'Anotar venta o gasto' : 'Record a sale or expense'}
          </Link>
        }
      />

      <dl className="mt-7 max-w-xl divide-y divide-n-200 border-y border-n-200 text-lg sm:flex sm:divide-x sm:divide-y-0">
        {cifras.map(([rotulo, valor]) => (
          <div
            key={rotulo}
            className="flex items-baseline justify-between gap-4 py-2.5 sm:block sm:flex-1 sm:px-5 sm:first:pl-0"
          >
            <dt className="text-md text-n-700">{rotulo}</dt>
            <dd className="font-semibold tabular-nums text-n-1000">{summaryLoading ? '…' : cop(valor, language)}</dd>
          </div>
        ))}
      </dl>

      {borradores.length > 0 && (
        <Aviso
          className="mt-6"
          accion={
            <Link href={`/workspace/pyme/${book.id}?ver=revisar`} className={ENLACE_SUELTO}>
              {es ? 'Revisar y confirmar' : 'Review and confirm'}
            </Link>
          }
        >
          {es
            ? `${borradores.length} ${borradores.length === 1 ? 'renglón leído de una foto espera' : 'renglones leídos de fotos esperan'} su revisión. No suman hasta que los confirme.`
            : `${borradores.length} ${borradores.length === 1 ? 'line read from a photo needs' : 'lines read from photos need'} your review. They do not count until you confirm them.`}
        </Aviso>
      )}

      <section aria-labelledby="movimientos" className="mt-9">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="movimientos" className="font-heading text-xl text-n-1000">
            {es ? 'Movimientos' : 'Entries'}
          </h2>
          <Opciones
            etiqueta={es ? 'Mostrar' : 'Show'}
            valor={filtro}
            onChange={setFiltro}
            opciones={[
              { valor: 'todos', texto: es ? 'Todo' : 'All' },
              { valor: 'ingreso', texto: es ? 'Ventas' : 'Sales' },
              { valor: 'egreso', texto: es ? 'Gastos' : 'Expenses' },
            ]}
          />
        </div>
        {mov.loading ? (
          <Cargando filas={6} />
        ) : mov.failed ? (
          <ErrorDeCarga className="mt-4" idioma={language} onReintentar={() => void mov.reload()}>
            {es ? 'No pudimos leer los movimientos del mes.' : 'We could not read this month’s entries.'}
          </ErrorDeCarga>
        ) : visibles.length === 0 ? (
          <p className="mt-4 text-lg text-n-700">
            {filtro === 'ingreso'
              ? es ? 'No hay ventas este mes.' : 'No sales this month.'
              : filtro === 'egreso'
                ? es ? 'No hay gastos este mes.' : 'No expenses this month.'
                : es ? 'No hay ventas ni gastos este mes.' : 'No sales or expenses this month.'}
          </p>
        ) : (
          <table className="tabla mt-2">
            <thead>
              <tr>
                <th scope="col" className="w-20 sm:w-28">{es ? 'Fecha' : 'Date'}</th>
                <th scope="col">{es ? 'Qué fue' : 'Item'}</th>
                <th scope="col" className="cifra">{es ? 'Valor' : 'Amount'}</th>
              </tr>
            </thead>
            <tbody className="text-md">
              {visibles.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap text-n-700">{fechaCivil(e.entryDate, language)}</td>
                  <th scope="row">
                    <span className="break-words">{e.description}</span>
                    <span className="mt-0.5 block text-n-700">
                      {e.kind === 'ingreso' ? (es ? 'Venta' : 'Sale') : es ? 'Gasto' : 'Expense'}
                      {e.category && `, ${e.category}`}
                      {e.uploadId && (es ? ', de una foto' : ', from a photo')}
                    </span>
                  </th>
                  <td className="cifra font-semibold text-n-1000">{cop(Number(e.amount), language)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {mov.entries.length === MAXIMO && (
          <p className="mt-3 text-md text-n-700">
            {es
              ? `Se muestran los primeros ${MAXIMO} movimientos del mes. Los totales sí los incluyen todos.`
              : `Showing the first ${MAXIMO} entries of the month. The totals include all of them.`}
          </p>
        )}
      </section>

      <p className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-md">
        <Link href={`/workspace/pyme/${book.id}`} className={ENLACE_SUELTO}>
          {es ? 'Buscar en otros meses' : 'Search other months'}
        </Link>
        <a href={`/api/pyme/books/${book.id}/export.xlsx`} download className={ENLACE_SUELTO}>
          {es ? 'Descargar en Excel' : 'Download as Excel'}
        </a>
        <Link href="/workspace/pyme/libros" className={ENLACE_SUELTO}>
          {es ? 'Mis libros' : 'My books'}
        </Link>
      </p>
    </PymeSubpageShell>
  );
}
