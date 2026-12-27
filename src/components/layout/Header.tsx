'use client';

import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';

const FOCO_FRANJA =
  'rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bar-gold';
const ENLACE_FRANJA = `inline-flex h-10 items-center text-md text-bar-fg underline-offset-4 hover:underline ${FOCO_FRANJA}`;

/**
 * Encabezado de las páginas públicas. Oscuro en los dos temas, como la franja
 * del espacio de trabajo. `simple` deja sólo la marca y el idioma (ingreso).
 */
export function Header({ simple = false }: { simple?: boolean }) {
  const { language, setLanguage, t } = useLanguage();
  const other = language === 'es' ? 'en' : 'es';

  return (
    <header className="bg-bar text-bar-fg">
      <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-5 px-5 md:gap-7 md:px-8">
        <Link
          href="/"
          aria-label={t.nav.home}
          className={`mr-auto font-heading text-2xl leading-none ${FOCO_FRANJA}`}
        >
          1<span className="text-bar-gold">+</span>1
        </Link>
        {!simple && (
          <nav aria-label={t.nav.sections} className="hidden gap-7 md:flex">
            <Link href="/#que-hace" className={ENLACE_FRANJA}>{t.nav.what}</Link>
            <Link href="/#comprobaciones" className={ENLACE_FRANJA}>{t.nav.checks}</Link>
            <Link href="/#faq" className={ENLACE_FRANJA}>{t.nav.faq}</Link>
          </nav>
        )}
        <button
          type="button"
          lang={other}
          onClick={() => setLanguage(other)}
          className={`${ENLACE_FRANJA} text-bar-muted hover:text-bar-fg`}
        >
          {t.nav.switchTo}
        </button>
        {!simple && (
          <Link
            href="/workspace"
            className={`inline-flex h-10 items-center rounded-md bg-bar-gold px-4 text-md font-semibold text-black transition-colors hover:bg-bar-fg ${FOCO_FRANJA}`}
          >
            {t.nav.signIn}
          </Link>
        )}
      </div>
    </header>
  );
}
