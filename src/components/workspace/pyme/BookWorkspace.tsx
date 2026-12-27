'use client';

/** Un libro (/workspace/pyme/[bookId]): movimientos, lectura de fotos e informe del mes. */
import Link from 'next/link';
import { useCallback, useState, type KeyboardEvent } from 'react';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLanguage } from '@/context/LanguageContext';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { cn } from '@/lib/utils';
import { EntryReview } from './EntryReview';
import { Ledger } from './Ledger';
import { MonthlyReport } from './MonthlyReport';
import { PhotoUploader } from './PhotoUploader';
import { PymeSubpageShell } from './PymeSubpageShell';
import { Cargando, ENLACE_PRIMARIO, ENLACE_SECUNDARIO, ENLACE_SUELTO, ErrorDeCarga } from './ui';
import type { PymeBook } from './types';

type TabKey = 'ledger' | 'upload' | 'reports';
const TABS: readonly TabKey[] = ['ledger', 'upload', 'reports'];

export function BookWorkspace({ bookId, initialTab = 'ledger' }: { bookId: string; initialTab?: TabKey }) {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const tt = t.pyme.book;
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [draftRefreshKey, setDraftRefreshKey] = useState(0);

  const load = useCallback(
    async (signal: AbortSignal): Promise<PymeBook | null> => {
      const res = await fetch(`/api/pyme/books/${bookId}`, { signal });
      if (res.status === 404) return null;
      const json = (await res.json()) as { ok: boolean; book?: PymeBook };
      if (!res.ok || !json.ok || !json.book) throw new Error('load_failed');
      return json.book;
    },
    [bookId],
  );
  const { data: book, loading, error, reload } = useAsyncResource(load);
  const refreshDrafts = useCallback(() => setDraftRefreshKey((k) => k + 1), []);

  if (!book) {
    return (
      <PymeSubpageShell>
        <SectionHeader
          titleAs="h1"
          title={es ? 'Libro' : 'Book'}
          subtitle={!loading && error === null ? tt.not_found : undefined}
        />
        {loading && <Cargando />}
        {error !== null && (
          <ErrorDeCarga className="mt-6" idioma={language} onReintentar={() => void reload()}>
            {tt.load_error}
          </ErrorDeCarga>
        )}
        <Link href="/workspace/pyme/libros" className={`${ENLACE_SUELTO} mt-5`}>
          {tt.back}
        </Link>
      </PymeSubpageShell>
    );
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const paso = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!paso) return;
    const next = TABS[(TABS.indexOf(tab) + paso + TABS.length) % TABS.length];
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <PymeSubpageShell>
      <SectionHeader
        titleAs="h1"
        title={book.name}
        subtitle={book.currency === 'COP' ? undefined : `${t.pyme.landing.new_book_currency}: ${book.currency}`}
        actions={
          <Link href={`/workspace/pyme/${bookId}/subir`} className={tab === 'upload' ? ENLACE_SECUNDARIO : ENLACE_PRIMARIO}>
            {es ? 'Anotar venta o gasto' : 'Record a sale or expense'}
          </Link>
        }
      />
      <div
        role="tablist"
        aria-label={es ? 'Secciones del libro' : 'Book sections'}
        onKeyDown={onKeyDown}
        className="mt-7 flex gap-6 overflow-x-auto border-b border-n-300"
      >
        {TABS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`tab-${key}`}
            aria-selected={tab === key}
            aria-controls="panel-libro"
            tabIndex={tab === key ? 0 : -1}
            onClick={() => setTab(key)}
            className={cn(
              'min-h-11 shrink-0 border-b-2 text-md transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gold-500',
              tab === key
                ? 'border-gold-500 font-semibold text-n-1000'
                : 'border-transparent text-n-700 hover:text-n-1000',
            )}
          >
            {tt.tabs[key]}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="panel-libro" aria-labelledby={`tab-${tab}`} className="mt-7">
        {tab === 'ledger' && <Ledger bookId={bookId} currency={book.currency} />}
        {tab === 'upload' && (
          <div className="space-y-10">
            <EntryReview bookId={bookId} refreshKey={draftRefreshKey} />
            <section aria-labelledby="otra-foto" className="border-t border-n-200 pt-8">
              <h2 id="otra-foto" className="mb-2 font-heading text-xl text-n-1000">
                {es ? 'Leer una foto' : 'Read a photo'}
              </h2>
              <PhotoUploader bookId={bookId} onUploadsComplete={refreshDrafts} />
            </section>
          </div>
        )}
        {tab === 'reports' && <MonthlyReport bookId={bookId} currency={book.currency} />}
      </div>
    </PymeSubpageShell>
  );
}
