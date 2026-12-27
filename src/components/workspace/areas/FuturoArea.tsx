'use client';

/**
 * Proyecciones: lo que se puede proyectar con el último informe, lo que se
 * calcula en Indicadores y los proyectos que la persona ha evaluado.
 *
 * Esta vista no simula nada: los meses de caja y el Monte Carlo son N/D aquí
 * porque su fuente es el libro mayor (auditoría ratios-kpis-01).
 */
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLanguage } from '@/context/LanguageContext';
import { useModoSinBase } from '@/context/ModoSinBaseContext';
import { useAncoraView } from '@/hooks/useAncoraView';
import { formatCop, formatDecimal } from '@/lib/charts/format';
import { AreaTable, type AreaTableRow } from './shared/AreaTable';
import { TextLink, BalanceUnread, UploadBalanceLink } from './shared/links';
import { SavedProjectsTable, useSavedProjects } from './shared/SavedProjects';

export function FuturoArea() {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const ds = t.elite.dataStatus;
  const nd = ds.notAvailable;
  const { view, loading, failed } = useAncoraView();
  const { meta, niif, derived } = view;
  const projects = useSavedProjects();
  const revenue = derived.oportunidades.expansionIngresos;
  const growth = derived.crecimientoIngresosPct;

  // El enlace lleva a una pantalla que lee el libro mayor.
  const indicators = useModoSinBase() ? null : (
    <span className="whitespace-nowrap">
      <TextLink href="/workspace/comando">{es ? 'Abrir Indicadores' : 'Open Indicators'}</TextLink>
    </span>
  );
  const rows: AreaTableRow[] = [
    {
      id: 'revenue',
      name: es ? 'Ingresos del próximo periodo' : 'Next period revenue',
      value: revenue == null ? nd : formatCop(revenue, language),
      tone: revenue == null ? 'muted' : undefined,
      cells: [
        revenue != null && growth != null
          ? es
            ? `Ingresos de ${meta.periodoActual} por ${formatCop(niif.ingresos)}, si se repite el crecimiento de ${formatDecimal(growth, 1)}% frente a ${meta.periodoComparativo}.`
            : `${meta.periodoActual} revenue of ${formatCop(niif.ingresos, 'en')}, if the ${formatDecimal(growth, 1, 'en')}% growth over ${meta.periodoComparativo} repeats.`
          : es
            ? 'Últimos ingresos con el mismo crecimiento del periodo anterior.'
            : 'Latest revenue with the same growth as the previous period.',
        revenue == null
          ? es
            ? 'Dos periodos de igual duración en los que los ingresos crezcan.'
            : 'Two periods of equal length with growing revenue.'
          : null,
      ],
    },
    {
      id: 'runway',
      name: ds.futuro.runwayLabel,
      value: nd,
      tone: 'muted',
      cells: [ds.futuro.runwayReason, indicators],
    },
    {
      id: 'monte-carlo',
      name: ds.futuro.monteCarloTitle,
      value: nd,
      tone: 'muted',
      cells: [ds.futuro.monteCarloEmpty, indicators],
    },
  ];

  return (
    <div data-modulo="futuro">
      <SectionHeader
        titleAs="h1"
        title={es ? 'Proyecciones' : 'Projections'}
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
                ? 'Sin datos de su empresa. Con dos periodos cargados se proyectan los ingresos.'
                : 'No data from your company. With two periods loaded, revenue is projected.'}
            </span>
          )
        }
        actions={!view.hasData && !loading && !failed && <UploadBalanceLink />}
      />

      <div className="mt-8">
        <AreaTable
          caption={es ? 'Proyecciones de la empresa' : 'Company projections'}
          columns={
            es
              ? ['Proyección', 'Valor', 'De dónde sale', 'Qué falta']
              : ['Projection', 'Value', 'Where it comes from', 'What is missing']
          }
          rows={rows}
        />
      </div>

      <section aria-labelledby="futuro-proyectos" className="mt-12">
        <h2 id="futuro-proyectos" className="font-heading text-xl text-n-1000">
          {es ? 'Proyectos evaluados' : 'Evaluated projects'}
        </h2>
        {projects.length > 0 ? (
          <>
            <p className="mt-1 mb-3 text-sm text-n-700">
              {es ? 'Guardados en este navegador. Evalúe otro en ' : 'Saved in this browser. Evaluate another in '}
              <TextLink href="/workspace/futuro/factibilidad">{es ? 'Factibilidad' : 'Feasibility'}</TextLink>.
            </p>
            <SavedProjectsTable projects={projects} language={language} />
          </>
        ) : (
          <p className="mt-2 text-md leading-normal text-n-700">
            {es
              ? 'No hay proyectos guardados en este navegador. Calcule el VPN y la TIR de uno en '
              : 'There are no saved projects in this browser. Compute the NPV and IRR of one in '}
            <TextLink href="/workspace/futuro/factibilidad">{es ? 'Factibilidad' : 'Feasibility'}</TextLink>.
          </p>
        )}
      </section>
    </div>
  );
}
