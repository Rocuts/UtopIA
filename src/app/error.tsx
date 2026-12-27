'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { ENLACE } from '@/components/privacy/estilos';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';

const TEXTS = {
  es: {
    title: 'No pudimos abrir esta página',
    body: 'Vuelva a intentarlo. Si pasa de nuevo, espere unos minutos o vuelva al inicio.',
    retry: 'Reintentar',
    home: 'Ir al inicio',
    reference: 'Si pide ayuda, dé este código:',
  },
  en: {
    title: 'We could not open this page',
    body: 'Try again. If it happens again, wait a few minutes or go back to the home page.',
    retry: 'Try again',
    home: 'Go to the home page',
    reference: 'If you ask for help, give this code:',
  },
} as const;

/** Error de las páginas fuera del espacio de trabajo, que tiene el suyo. */
export default function PublicError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = TEXTS[useLanguage().language];
  const digest =
    error && typeof error === 'object' && 'digest' in error && typeof error.digest === 'string'
      ? error.digest
      : null;

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main role="alert" className="mx-auto min-h-screen max-w-xl px-5 py-20">
      <h1 className="font-heading text-4xl leading-tight text-n-1000">{t.title}</h1>
      <p className="mt-3 text-md leading-normal text-n-700">{t.body}</p>
      <div className="mt-8 flex flex-wrap items-center gap-6">
        <Button size="lg" onClick={() => retry()}>{t.retry}</Button>
        <Link href="/" className={ENLACE}>{t.home}</Link>
      </div>
      {/* Sólo el identificador: el mensaje puede traer detalles internos. */}
      {digest && (
        <p className="mt-10 text-sm text-n-700">
          {t.reference} <code className="font-code">{digest}</code>
        </p>
      )}
    </main>
  );
}
