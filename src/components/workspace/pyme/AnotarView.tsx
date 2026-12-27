'use client';

/** Anotar venta o gasto (/workspace/pyme/[bookId]/subir): a mano o con foto. */
import Link from 'next/link';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLanguage } from '@/context/LanguageContext';
import { useSyncStatus } from '@/hooks/pyme/useSyncStatus';
import { AnotarMovimiento } from './AnotarMovimiento';
import { AvisoCola } from './AvisoCola';
import { PhotoUploader } from './PhotoUploader';
import { PymeSubpageShell } from './PymeSubpageShell';
import { ENLACE_SUELTO } from './ui';

export function AnotarView({ bookId }: { bookId: string }) {
  const { language } = useLanguage();
  const es = language === 'es';
  const cola = useSyncStatus();
  return (
    <PymeSubpageShell>
      <SectionHeader titleAs="h1" title={es ? 'Anotar venta o gasto' : 'Record a sale or expense'} />
      <AvisoCola {...cola} />
      <div className="mt-7 grid gap-x-14 gap-y-12 lg:grid-cols-2">
        <AnotarMovimiento bookId={bookId} />
        <section aria-labelledby="con-foto" className="border-t border-n-200 pt-8 lg:border-t-0 lg:pt-0">
          <h2 id="con-foto" className="mb-2 font-heading text-xl text-n-1000">
            {es ? 'Con una foto' : 'With a photo'}
          </h2>
          <PhotoUploader bookId={bookId} />
        </section>
      </div>
      <Link href="/workspace/pyme/libro" className={`${ENLACE_SUELTO} mt-8`}>
        {es ? 'Ver ventas y gastos' : 'See sales and expenses'}
      </Link>
    </PymeSubpageShell>
  );
}
