'use client';

import Link from 'next/link';
import { ENLACE } from '@/components/privacy/estilos';
import { useLanguage } from '@/context/LanguageContext';

const TEXTS = {
  es: {
    title: 'Esta página no existe',
    body: 'El enlace puede estar incompleto o la página cambió de lugar.',
    home: 'Ir al inicio',
    app: 'Entrar a la aplicación',
  },
  en: {
    title: 'This page does not exist',
    body: 'The link may be incomplete, or the page has moved.',
    home: 'Go to the home page',
    app: 'Open the app',
  },
} as const;

/** Ruta inexistente fuera del espacio de trabajo, que tiene la suya. */
export default function NotFound() {
  const t = TEXTS[useLanguage().language];
  return (
    <main className="mx-auto min-h-screen max-w-xl px-5 py-20">
      <h1 className="font-heading text-4xl leading-tight text-n-1000">{t.title}</h1>
      <p className="mt-3 text-md leading-normal text-n-700">{t.body}</p>
      <div className="mt-8 flex flex-wrap items-center gap-6">
        <Link href="/" className={ENLACE}>{t.home}</Link>
        <Link href="/workspace" prefetch={false} className={ENLACE}>{t.app}</Link>
      </div>
    </main>
  );
}
