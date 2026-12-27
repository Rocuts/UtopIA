'use client';

/**
 * Resumen de «Mi negocio» (/workspace/pyme): cuánto vendió, cuánto gastó, qué
 * vence y si ya le toca cobrar IVA. Una sola acción: anotar una venta o un gasto.
 *
 * El umbral que se muestra es el de NO responsable de IVA / INC (3.500 UVT,
 * Art. 437 par. 3 E.T. y Art. 908 par. 4 E.T.), no el tope del Régimen Simple
 * (100.000 UVT, Art. 905 num. 2 E.T.): son responsabilidades distintas.
 */
import Link from 'next/link';
import { fechaBogota } from '@/data/calendars/vigencia';
import { useLanguage } from '@/context/LanguageContext';
import { useSyncStatus } from '@/hooks/pyme/useSyncStatus';
import { AnioGravableNoDisponibleError, umbralNoResponsableIvaInc } from '@/lib/tax/taxCalculator';
import { AvisoCola } from '@/components/workspace/pyme/AvisoCola';
import { PymeSubpageShell } from '@/components/workspace/pyme/PymeSubpageShell';
import { VIGENCIA_COPY, conAnio } from '@/components/workspace/pyme/vigencia-copy';
import {
  usePymeBook,
  usePymeDeadlines,
  usePymeSummary,
} from '@/components/workspace/pyme/usePymeData';
import {
  Cargando,
  ENLACE_PRIMARIO,
  ErrorDeCarga,
  ENLACE_SUELTO,
  TablaVencimientos,
  cop,
  mayuscula,
  nombreMes,
} from '@/components/workspace/pyme/ui';

/** Umbral de IVA/INC del año en pesos; `null` si aún no hay UVT oficial. */
function umbralIvaDelAnio(anio: number): number | null {
  try {
    return umbralNoResponsableIvaInc(anio);
  } catch (e) {
    if (e instanceof AnioGravableNoDisponibleError) return null;
    throw e;
  }
}

export function PymeHub() {
  const { language } = useLanguage();
  const es = language === 'es';
  const [anio, mes] = fechaBogota().split('-').map(Number);

  const { book, loading: bookLoading, failed, reload } = usePymeBook();
  const { summary, loading: summaryLoading } = usePymeSummary(book?.id ?? null, anio, mes);
  const { upcoming, loading: deadlinesLoading } = usePymeDeadlines();
  const cola = useSyncStatus();

  const totals = summary?.totals ?? null;
  const previo = summary?.previous ?? null;
  const cargando = bookLoading || summaryLoading;
  const sinLibro = !bookLoading && !failed && !book;

  const filas = [
    { rotulo: es ? 'Vendió' : 'Sold', actual: totals?.ingresos, antes: previo?.ingresos },
    { rotulo: es ? 'Gastó' : 'Spent', actual: totals?.egresos, antes: previo?.egresos },
    { rotulo: es ? 'Le quedó' : 'Left over', actual: totals?.margen, antes: previo?.margen, total: true },
  ];

  return (
    <PymeSubpageShell>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
        <div>
          <h1 className="font-heading text-3xl leading-display text-n-1000 md:text-4xl">
            {es ? 'Mi negocio' : 'My business'}
          </h1>
          {book && <p className="mt-2 text-lg text-n-700">{book.name}</p>}
        </div>
        {!sinLibro && (
          <Link
            href={book ? `/workspace/pyme/${book.id}/subir` : '/workspace/pyme/subir'}
            className={`${ENLACE_PRIMARIO} w-full sm:w-auto`}
          >
            {es ? 'Anotar venta o gasto' : 'Record a sale or expense'}
          </Link>
        )}
      </header>

      <AvisoCola {...cola} />

      <div className="mt-8 grid gap-x-14 gap-y-12 xl:grid-cols-2">
        <section aria-labelledby="este-mes">
          <h2 id="este-mes" className="font-heading text-xl text-n-1000">
            {mayuscula(nombreMes(anio, mes, language))}
          </h2>
          {failed ? (
            <ErrorDeCarga className="mt-3" idioma={language} onReintentar={() => void reload()}>
              {es
                ? 'No pudimos leer sus ventas y gastos. Revise la conexión e intente de nuevo.'
                : 'We could not read your sales and expenses. Check the connection and try again.'}
            </ErrorDeCarga>
          ) : cargando ? (
            <Cargando filas={3} />
          ) : sinLibro ? (
            <>
              <p className="mt-2 max-w-xl text-lg leading-normal text-n-700">
                {es
                  ? 'Todavía no tiene un libro. Es donde quedan anotadas sus ventas y sus gastos; con eso le decimos cuánto le quedó cada mes.'
                  : 'You do not have a book yet. It keeps your sales and expenses; with it we can tell you what was left each month.'}
              </p>
              <Link href="/workspace/pyme/libros" className={`${ENLACE_PRIMARIO} mt-5 w-full sm:w-auto`}>
                {es ? 'Crear mi libro' : 'Create my book'}
              </Link>
            </>
          ) : (
            <>
              <table className="tabla mt-2">
                <thead>
                  <tr>
                    <th scope="col"><span className="sr-only">{es ? 'Concepto' : 'Item'}</span></th>
                    <th scope="col" className="cifra">{es ? 'Este mes' : 'This month'}</th>
                    {previo && (
                      <th scope="col" className="cifra">
                        {mayuscula(nombreMes(mes === 1 ? anio - 1 : anio, mes === 1 ? 12 : mes - 1, language, false))}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="text-lg">
                  {filas.map((f) => (
                    <tr key={f.rotulo} className={f.total ? 'total' : undefined}>
                      <th scope="row">{f.rotulo}</th>
                      <td className="cifra font-semibold text-n-1000">{cop(f.actual, language)}</td>
                      {previo && <td className="cifra text-n-700">{cop(f.antes, language)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              {!summary ? (
                <p role="alert" className="mt-3 text-md text-n-700">
                  {es
                    ? 'N/D: no pudimos leer los totales del mes. Vuelva a abrir la página en unos minutos.'
                    : 'N/A: we could not read this month’s totals. Open the page again in a few minutes.'}
                </p>
              ) : summary.entryCount === 0 ? (
                <p className="mt-3 text-md text-n-700">
                  {es ? 'Aún no ha confirmado ventas ni gastos este mes.' : 'No confirmed sales or expenses this month yet.'}
                </p>
              ) : null}
              <Link href="/workspace/pyme/libro" className={`${ENLACE_SUELTO} mt-2`}>
                {es ? 'Ver ventas y gastos' : 'See sales and expenses'}
              </Link>
            </>
          )}
        </section>

        <section aria-labelledby="lo-que-vence">
          <h2 id="lo-que-vence" className="font-heading text-xl text-n-1000">
            {es ? 'Lo próximo que vence' : 'Next due'}
          </h2>
          {deadlinesLoading ? (
            <Cargando filas={3} />
          ) : upcoming.length === 0 ? (
            <p className="mt-2 max-w-xl text-lg leading-normal text-n-700">
              {es
                ? 'No pudimos cargar el calendario de la DIAN. Intente de nuevo en unos minutos.'
                : 'We could not load the DIAN calendar. Try again in a few minutes.'}
            </p>
          ) : (
            <>
              <TablaVencimientos filas={upcoming.slice(0, 3)} idioma={language} />
              <p className="mt-3 text-sm text-n-700">
                {es
                  ? 'El día exacto depende del último dígito de su NIT.'
                  : 'The exact day depends on the last digit of your tax ID.'}
              </p>
              <Link href="/workspace/pyme/fechas" className={`${ENLACE_SUELTO} mt-1`}>
                {es ? 'Ver todas las fechas' : 'See all dates'}
              </Link>
            </>
          )}
        </section>

        {summary && summary.yearIngresos !== null && (
          <UmbralIva anio={anio} ventas={summary.yearIngresos} />
        )}
      </div>
    </PymeSubpageShell>
  );
}

/** Ventas del año frente al umbral de 3.500 UVT. */
function UmbralIva({ anio, ventas }: { anio: number; ventas: number }) {
  const { language } = useLanguage();
  const es = language === 'es';
  const umbral = umbralIvaDelAnio(anio);
  const fraccion = umbral === null ? null : ventas / umbral;

  return (
    <section aria-labelledby="iva">
      <h2 id="iva" className="font-heading text-xl text-n-1000">
        {umbral === null
          ? conAnio(VIGENCIA_COPY[language].ivaNdTitulo, anio)
          : es ? '¿Ya le toca cobrar IVA?' : 'Do you have to charge VAT yet?'}
      </h2>
      <p className="mt-2 max-w-xl text-lg leading-normal text-n-700">
        {fraccion === null
          ? conAnio(VIGENCIA_COPY[language].ivaNdCuerpo, anio)
          : fraccion >= 1
            ? es
              ? 'Sí. Sus ventas del año pasan las 3.500 UVT: le toca inscribirse como responsable de IVA (Art. 437 par. 3 E.T.). Esto NO lo saca del Régimen Simple, cuyo tope es 100.000 UVT.'
              : 'Yes. Your sales this year exceed 3,500 UVT: you must register for VAT (Art. 437 par. 3 Tax Code). This does NOT remove you from the Simple Regime, whose cap is 100,000 UVT.'
            : fraccion >= 0.8
              ? es
                ? 'Todavía no, pero está cerca de las 3.500 UVT desde donde le toca inscribirse como responsable de IVA. Consúltelo con su contador antes de pasarlas.'
                : 'Not yet, but you are close to the 3,500 UVT at which you must register for VAT. Check with your accountant before you reach them.'
              : es
                ? 'Todavía no. No ha llegado a las 3.500 UVT desde donde le tocaría cobrar IVA.'
                : 'Not yet. You have not reached the 3,500 UVT at which you would have to charge VAT.'}
      </p>
      <table className="tabla mt-3">
        <tbody className="text-md">
          <tr>
            <th scope="row">{es ? `Sus ventas de ${anio}` : `Your ${anio} sales`}</th>
            <td className="cifra font-semibold text-n-1000">{cop(ventas, language)}</td>
          </tr>
          {umbral !== null && (
            <tr>
              <th scope="row">{es ? 'Cobrar IVA desde (3.500 UVT)' : 'Charge VAT from (3,500 UVT)'}</th>
              <td className="cifra text-n-700">{cop(umbral, language)}</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
