'use client';

/**
 * Valoración: cada método con su valor, cómo se obtiene y qué le falta.
 *
 * Sólo pinta campos de AncoraView; lo que falta es N/D con el dato que lo
 * resuelve. Un múltiplo sin deuda neta es valor de la EMPRESA, nunca «valor de
 * salida» (auditoría valoracion-01).
 */
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLanguage } from '@/context/LanguageContext';
import { useAncoraView } from '@/hooks/useAncoraView';
import { formatCop } from '@/lib/charts/format';
import { AreaTable, type AreaTableRow } from './shared/AreaTable';
import { TextLink, BalanceUnread, UploadBalanceLink } from './shared/links';

export function ValorArea() {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const ds = t.elite.dataStatus;
  const { view, loading, failed } = useAncoraView();
  const { niif, meta } = view;
  const v = view.derived.valoracion;

  const nd = ds.notAvailable;
  const cop = (n: number | null) => (n == null ? nd : formatCop(n, language));
  const needsBalance = es ? 'Un balance cargado.' : 'A loaded trial balance.';
  const method = (
    id: string,
    name: string,
    value: number | null,
    basis: string,
    missing: string | null,
    total = false,
  ): AreaTableRow => ({
    id,
    name,
    value: cop(value),
    tone: value == null && !total ? 'muted' : undefined,
    cells: [basis, missing],
    total,
  });

  const methods: AreaTableRow[] = [
    method(
      'ev-ebit',
      ds.valor.evEbitLabel,
      v.evEbit,
      es
        ? `EBIT operacional${niif.ebitOperacional == null ? '' : ` de ${cop(niif.ebitOperacional)}`} por 6. Incluye la deuda.`
        : `Operating EBIT${niif.ebitOperacional == null ? '' : ` of ${cop(niif.ebitOperacional)}`} times 6. Debt included.`,
      !view.hasData
        ? needsBalance
        : v.evEbit == null
          ? ds.valor.evEbitReason
          : es
            ? 'Deuda financiera neta, para pasar al valor del patrimonio.'
            : 'Net financial debt, to reach equity value.',
    ),
    method(
      'book',
      ds.valor.equityBookLabel,
      v.liquidacion,
      es ? 'Activo menos pasivo del balance.' : 'Assets minus liabilities on the balance sheet.',
      v.liquidacion == null ? needsBalance : null,
    ),
    method(
      'dcf',
      es ? 'Flujos de caja descontados' : 'Discounted cash flow',
      v.dcf,
      es ? 'Flujos proyectados, traídos a hoy con el WACC.' : 'Projected cash flows, discounted at the WACC.',
      v.dcf == null ? (es ? 'Flujos proyectados y WACC.' : 'Projected cash flows and WACC.') : null,
    ),
    method(
      'gordon',
      es ? 'Crecimiento perpetuo (Gordon)' : 'Perpetual growth (Gordon)',
      v.gordon,
      es ? 'Flujo normalizado sobre WACC menos crecimiento.' : 'Normalized cash flow over WACC minus growth.',
      v.gordon == null ? (es ? 'WACC y tasa de crecimiento.' : 'WACC and growth rate.') : null,
    ),
    method(
      'comparables',
      es ? 'Transacciones comparables' : 'Comparable transactions',
      v.transacciones,
      es ? 'Precios pagados por empresas parecidas.' : 'Prices paid for similar companies.',
      v.transacciones == null ? (es ? 'Operaciones comparables con fuente.' : 'Sourced comparable deals.') : null,
    ),
    method(
      'exit',
      ds.valor.exitValueLabel,
      v.ponderado,
      es ? 'Promedio de los métodos que miden el patrimonio.' : 'Average of the methods that measure equity.',
      v.ponderado == null ? ds.valor.exitValueReason : null,
      true,
    ),
  ];

  const base: { label: string; now: number | null; prev: number | null }[] = [
    { label: ds.valor.ebitLabel, now: niif.ebitOperacional, prev: niif.ebitOperacionalPrev },
    { label: es ? 'Utilidad neta' : 'Net profit', now: niif.utilidadNeta, prev: niif.utilidadNetaPrev },
    { label: es ? 'Pasivo total' : 'Total liabilities', now: niif.pasivos, prev: niif.pasivosPrev },
    { label: es ? 'Patrimonio' : 'Equity', now: niif.patrimonio, prev: niif.patrimonioPrev },
    { label: es ? 'Efectivo' : 'Cash', now: niif.efectivo, prev: niif.efectivoPrev },
  ];

  return (
    <div data-modulo="valor">
      <SectionHeader
        titleAs="h1"
        title={es ? 'Valoración' : 'Valuation'}
        subtitle={
          view.hasData ? (
            [meta.empresa, meta.periodoActual].filter(Boolean).join(', ')
          ) : loading ? (
            <span role="status">{es ? 'Buscando el último balance.' : 'Looking for the latest balance.'}</span>
          ) : failed ? (
            <BalanceUnread language={language} />
          ) : (
            <span role="status">
              {es
                ? 'Sin datos de su empresa. Con el balance se calculan los dos primeros métodos; los demás piden supuestos.'
                : 'No data from your company. The trial balance is enough for the first two methods; the others need assumptions.'}
            </span>
          )
        }
        actions={!view.hasData && !loading && !failed && <UploadBalanceLink />}
      />

      <div className="mt-8">
        <AreaTable
          caption={es ? 'Métodos de valoración' : 'Valuation methods'}
          columns={
            es
              ? ['Método', 'Valor', 'Cómo se obtiene', 'Qué falta']
              : ['Method', 'Value', 'How it is obtained', 'What is missing']
          }
          rows={methods}
        />
      </div>
      <p className="mt-4 max-w-3xl text-sm leading-normal text-n-700">
        {ds.valor.assumptionsNote}{' '}
        {es ? 'Para calcular los métodos que piden supuestos, abra ' : 'To compute the methods that need assumptions, open '}
        <TextLink href="/workspace/valor/valoracion">{t.elite.areas.valor.submodules.valoracion.title}</TextLink>.
      </p>

      {view.hasData && (
        <section aria-labelledby="valor-base" className="mt-12 max-w-2xl">
          <h2 id="valor-base" className="font-heading text-xl text-n-1000">
            {es ? 'Cifras de partida' : 'Starting figures'}
          </h2>
          <table className="tabla mt-3">
            <thead>
              <tr>
                <th scope="col">Pesos</th>
                <th scope="col" className="cifra">{meta.periodoActual}</th>
                {meta.periodoComparativo && <th scope="col" className="cifra">{meta.periodoComparativo}</th>}
              </tr>
            </thead>
            <tbody>
              {base.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td className="cifra font-semibold text-n-1000">{cop(row.now)}</td>
                  {meta.periodoComparativo && <td className="cifra text-n-700">{cop(row.prev)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
