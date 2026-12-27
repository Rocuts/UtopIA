'use client';

/** Libro diario: listado de asientos con filtro de periodo y estado. */
import { useCallback, useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { Button } from '@/components/ui/Button';
import { EntriesTable, fetchEntries } from './EntriesTable';
import { fetchPeriods } from './periods';
import { controlClass, Field, LinkButton, LoadingRows, Notice, Page, PeriodOptions } from './ui';

const PAGE = 50;
type StatusFilter = '' | 'draft' | 'posted' | 'reversed';

const loadPeriods = (signal: AbortSignal) => fetchPeriods(undefined, signal);

export function JournalList() {
  const { t, language } = useLanguage();
  const ac = t.accounting;
  const es = language === 'es';

  const [periodId, setPeriodId] = useState('');
  const [status, setStatus] = useState<StatusFilter>('');
  const [offset, setOffset] = useState(0);

  const { data: periods } = useAsyncResource(loadPeriods);
  const load = useCallback(
    (signal: AbortSignal) => {
      // Una fila de más dice si hay página siguiente.
      const params: Record<string, string> = { limit: String(PAGE + 1), offset: String(offset) };
      if (periodId) params.periodId = periodId;
      if (status) params.status = status;
      return fetchEntries(params, signal);
    },
    [periodId, status, offset],
  );
  const { data, loading, error, reload } = useAsyncResource(load);
  const rows = (data ?? []).slice(0, PAGE);
  const hasNext = (data?.length ?? 0) > PAGE;
  const filtered = periodId !== '' || status !== '';

  return (
    <Page
      title={ac.journalList}
      subtitle={ac.journalListDesc}
      actions={
        <LinkButton href="/workspace/contabilidad/asientos/nuevo" variant="primary">
          {ac.newEntry}
        </LinkButton>
      }
    >
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label={ac.period} htmlFor="diario-periodo" className="w-full sm:w-64">
          <select
            id="diario-periodo"
            className={controlClass}
            value={periodId}
            onChange={(e) => {
              setPeriodId(e.target.value);
              setOffset(0);
            }}
          >
            <option value="">{es ? 'Todos los periodos' : 'All periods'}</option>
            <PeriodOptions periods={periods ?? []} />
          </select>
        </Field>
        <Field label={ac.statusLabel} htmlFor="diario-estado" className="w-full sm:w-48">
          <select
            id="diario-estado"
            className={controlClass}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as StatusFilter);
              setOffset(0);
            }}
          >
            <option value="">{es ? 'Todos' : 'All'}</option>
            <option value="draft">{ac.status.draft}</option>
            <option value="posted">{ac.status.posted}</option>
            <option value="reversed">{ac.status.reversed}</option>
          </select>
        </Field>
      </div>

      {loading ? (
        <LoadingRows label={ac.loading} />
      ) : error ? (
        <Notice alert action={<Button variant="secondary" onClick={() => void reload()}>{ac.retry}</Button>}>
          {es
            ? 'No se pudieron cargar los asientos. Revise la conexión y vuelva a intentar.'
            : 'The entries could not be loaded. Check your connection and try again.'}
        </Notice>
      ) : rows.length === 0 ? (
        filtered || offset > 0 ? (
          <p className="text-md text-n-700">
            {es ? 'Ningún asiento cumple ese filtro.' : 'No entry matches that filter.'}
          </p>
        ) : (
          <div className="max-w-2xl">
            <p className="text-md leading-body text-n-700">
              {es
                ? 'Aún no hay asientos. Cargue los saldos iniciales o registre el primero a mano.'
                : 'There are no entries yet. Load the opening balances or record the first one by hand.'}
            </p>
            <div className="mt-4">
              <LinkButton href="/workspace/contabilidad/apertura">{ac.loadOpening}</LinkButton>
            </div>
          </div>
        )
      ) : (
        <>
          <EntriesTable entries={rows} />
          {(offset > 0 || hasNext) && (
            <nav
              aria-label={es ? 'Páginas de asientos' : 'Entry pages'}
              className="mt-4 flex items-center gap-3 text-sm text-n-700"
            >
              <Button variant="secondary" disabled={offset === 0} onClick={() => setOffset(offset - PAGE)}>
                {es ? 'Más recientes' : 'Newer'}
              </Button>
              <Button variant="secondary" disabled={!hasNext} onClick={() => setOffset(offset + PAGE)}>
                {es ? 'Más antiguos' : 'Older'}
              </Button>
              <span className="tabular-nums">
                {es ? `Del ${offset + 1} al ${offset + rows.length}` : `${offset + 1} to ${offset + rows.length}`}
              </span>
            </nav>
          )}
        </>
      )}
    </Page>
  );
}
