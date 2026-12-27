'use client';

/**
 * Entrada de Contabilidad: el periodo en curso y los últimos asientos. Sin
 * asientos, dice por dónde se empieza.
 */
import { useLanguage } from '@/context/LanguageContext';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { Button } from '@/components/ui/Button';
import { EntriesTable, fetchEntries, type EntryRow } from './EntriesTable';
import { activePeriodOf, fetchPeriods, formatDay, periodName, type AccountingPeriod } from './periods';
import { LinkButton, LoadingRows, Notice, Page, PeriodStatusBadge, TextLink } from './ui';

interface Resumen {
  period: AccountingPeriod | null;
  entries: EntryRow[];
}

async function load(signal: AbortSignal): Promise<Resumen> {
  const period = activePeriodOf(await fetchPeriods(new Date().getFullYear(), signal));
  const params: Record<string, string> = { limit: '10' };
  if (period) params.period = period.id;
  return { period, entries: await fetchEntries(params, signal) };
}

export function ContabilidadLanding() {
  const { t, language } = useLanguage();
  const ac = t.accounting;
  const es = language === 'es';
  const { data, loading, error, reload } = useAsyncResource(load);
  const period = data?.period ?? null;
  const entries = data?.entries ?? [];
  const empty = !loading && !error && entries.length === 0;

  return (
    <Page
      title={ac.title}
      subtitle={ac.tagline}
      actions={
        <LinkButton href="/workspace/contabilidad/asientos/nuevo" variant={empty ? 'secondary' : 'primary'}>
          {ac.newEntry}
        </LinkButton>
      }
    >
      {loading ? (
        <LoadingRows label={ac.loading} />
      ) : error ? (
        <Notice alert action={<Button variant="secondary" onClick={() => void reload()}>{ac.retry}</Button>}>
          {es
            ? 'No se pudieron cargar los asientos ni el periodo. Revise la conexión y vuelva a intentar.'
            : 'The entries and the period could not be loaded. Check your connection and try again.'}
        </Notice>
      ) : (
        <>
          <dl className="flex flex-wrap items-center gap-x-10 gap-y-3 border-y border-n-200 py-3 text-sm">
            <div className="flex items-center gap-3">
              <dt className="text-n-700">{ac.activePeriod}</dt>
              <dd className="flex items-center gap-3 font-semibold text-n-1000">
                {period ? (
                  <>
                    {periodName(period, language)}
                    <PeriodStatusBadge status={period.status} />
                  </>
                ) : (
                  (es ? 'Ninguno creado este año' : 'None created this year')
                )}
              </dd>
            </div>
            {period && (
              <div className="flex gap-3">
                <dt className="text-n-700">{es ? 'Fechas' : 'Dates'}</dt>
                <dd className="tabular-nums text-n-1000">
                  {es
                    ? `${formatDay(period.startsAt, language)} al ${formatDay(period.endsAt, language)}`
                    : `${formatDay(period.startsAt, language)} to ${formatDay(period.endsAt, language)}`}
                </dd>
              </div>
            )}
            <div className="sm:ml-auto">
              <TextLink href="/workspace/contabilidad/periodos">
                {period ? (es ? 'Ver periodos' : 'See periods') : es ? 'Abrir un periodo' : 'Open a period'}
              </TextLink>
            </div>
          </dl>

          <section aria-labelledby="ultimos-asientos" className="mt-8">
            <h2 id="ultimos-asientos" className="font-heading text-xl text-n-1000">
              {ac.recentEntries}
            </h2>
            {empty ? (
              <div className="mt-3 max-w-2xl">
                <p className="text-md leading-body text-n-700">
                  {period
                    ? es
                      ? `${periodName(period, language)} no tiene asientos. Se empieza por los saldos iniciales: el balance de prueba con que cerró el periodo anterior entra como un solo asiento de apertura.`
                      : `${periodName(period, language)} has no entries. Start with the opening balances: the trial balance the previous period closed with is recorded as a single opening entry.`
                    : es
                      ? 'No hay asientos. Se empieza por abrir un periodo y cargar los saldos iniciales con que cerró el anterior.'
                      : 'There are no entries. Start by opening a period and loading the balances the previous one closed with.'}
                </p>
                <div className="mt-4">
                  <LinkButton href="/workspace/contabilidad/apertura" variant="primary">
                    {ac.loadOpening}
                  </LinkButton>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-2">
                  <EntriesTable entries={entries} />
                </div>
                <p className="mt-4 text-sm">
                  <TextLink href="/workspace/contabilidad/asientos">
                    {es ? 'Ver todos los asientos' : 'See all entries'}
                  </TextLink>
                </p>
              </>
            )}
          </section>
        </>
      )}
    </Page>
  );
}
