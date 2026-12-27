'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="rounded-xs font-medium text-n-1000 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500"
    >
      {children}
    </Link>
  );
}

/** Acción que resuelve una página sin cifras: cargar el balance. */
/** «No se pudo leer» no es «no hay datos»: con un fallo no se invita a subir otro. */
export function BalanceUnread({ language }: { language: 'es' | 'en' }) {
  return (
    <span role="alert">
      {language === 'es'
        ? 'No se pudo leer el último balance. Recargue la página; si sigue igual, espere unos minutos.'
        : 'The latest balance could not be read. Reload the page; if it persists, wait a few minutes.'}
    </span>
  );
}

export function UploadBalanceLink() {
  const { language } = useLanguage();
  return (
    <Link
      href="/workspace/intake"
      className="inline-flex h-10 items-center rounded-md bg-n-900 px-4 text-sm font-semibold text-n-0 transition-colors hover:bg-n-1000 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 focus-visible:ring-offset-2 focus-visible:ring-offset-n-0"
    >
      {language === 'es' ? 'Subir balance' : 'Upload balance'}
    </Link>
  );
}
