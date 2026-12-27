'use client';

/** Nuevo asiento: carga los periodos y monta la captura con el abierto elegido. */
import { useLanguage } from '@/context/LanguageContext';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { Button } from '@/components/ui/Button';
import { JournalEntryForm } from './JournalEntryForm';
import { activePeriodOf, fetchPeriods } from './periods';
import { QuickStartPeriodButton } from './QuickStartPeriodButton';
import { LoadingRows, Notice, Page } from './ui';

const load = (signal: AbortSignal) => fetchPeriods(new Date().getFullYear(), signal);

export function NewEntryWorkspace() {
  const { t, language } = useLanguage();
  const ac = t.accounting;
  const { data, loading, error, reload } = useAsyncResource(load);
  const periods = data ?? [];
  const now = new Date();

  return (
    <Page title={ac.newEntry} subtitle={ac.newEntryDesc}>
      {loading ? (
        <LoadingRows label={ac.loading} />
      ) : error ? (
        <Notice alert action={<Button variant="secondary" onClick={() => void reload()}>{ac.retry}</Button>}>
          {language === 'es'
            ? 'No se pudieron cargar los periodos, y sin periodo no se puede registrar un asiento. Revise la conexión y vuelva a intentar.'
            : 'The periods could not be loaded, and an entry needs one. Check your connection and try again.'}
        </Notice>
      ) : periods.length === 0 ? (
        <QuickStartPeriodButton
          year={now.getFullYear()}
          month={now.getMonth() + 1}
          onPeriodOpened={() => void reload()}
        />
      ) : (
        <JournalEntryForm periods={periods} defaultPeriodId={activePeriodOf(periods)?.id ?? null} />
      )}
    </Page>
  );
}
