'use client';

/**
 * /workspace/pyme/subir: lleva a anotar en el primer libro, o a crearlo si no
 * hay. Sin esta ruta, «subir» caería en el segmento dinámico [bookId].
 */
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLanguage } from '@/context/LanguageContext';
import { PymeSubpageShell } from '@/components/workspace/pyme/PymeSubpageShell';
import { usePymeBook } from '@/components/workspace/pyme/usePymeData';
import { Cargando, ErrorDeCarga } from '@/components/workspace/pyme/ui';

export default function PymeSubirResolverPage() {
  const router = useRouter();
  const { language } = useLanguage();
  const es = language === 'es';
  const { book, loading, failed, reload } = usePymeBook();
  const bookId = book?.id;

  useEffect(() => {
    if (loading || failed) return;
    router.replace(bookId ? `/workspace/pyme/${bookId}/subir` : '/workspace/pyme/libros');
  }, [loading, failed, bookId, router]);

  return (
    <PymeSubpageShell>
      <SectionHeader titleAs="h1" title={es ? 'Anotar venta o gasto' : 'Record a sale or expense'} />
      {failed ? (
        <ErrorDeCarga className="mt-6" idioma={language} onReintentar={() => void reload()}>
          {es
            ? 'No pudimos abrir su libro. Revise la conexión e intente de nuevo.'
            : 'We could not open your book. Check the connection and try again.'}
        </ErrorDeCarga>
      ) : (
        <>
          <p role="status" className="mt-2 text-lg text-n-700">{es ? 'Abriendo su libro.' : 'Opening your book.'}</p>
          <Cargando filas={3} />
        </>
      )}
    </PymeSubpageShell>
  );
}
