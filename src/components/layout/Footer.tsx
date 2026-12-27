'use client';

import Link from 'next/link';
import { navVisible } from '@/components/workspace/shell/nav-map';
import { useLanguage } from '@/context/LanguageContext';
import { useModoSinBase } from '@/context/ModoSinBaseContext';

const PRODUCT = ['contabilidad', 'escudo', 'verdad', 'valor', 'pyme'].map((s) => `/workspace/${s}`);

export function Footer() {
  const { language, t } = useLanguage();
  const sinBase = useModoSinBase();
  const groups = [
    {
      heading: t.footer.product,
      links: navVisible(sinBase).filter((s) => PRODUCT.includes(s.href)).map((s) => ({ href: s.href, label: s[language] })),
    },
    {
      heading: t.footer.help,
      links: [
        { href: '/#faq', label: t.faq.title },
        ...(sinBase ? [] : [{ href: '/verificar', label: t.footer.verify }]),
        { href: '/privacidad', label: t.footer.privacy },
        { href: sinBase ? '/acceso' : '/login', label: t.nav.signIn },
      ],
    },
  ];

  return (
    <footer className="border-t border-n-300 bg-n-50 text-md text-n-700">
      <div className="mx-auto flex max-w-[1240px] flex-wrap justify-between gap-x-16 gap-y-10 px-5 py-12 md:px-8">
        <div className="max-w-sm">
          <p className="font-heading text-2xl leading-none text-n-1000">1+1</p>
          <p className="mt-4 leading-relaxed">{t.footer.notice}</p>
          <p className="mt-4 text-sm">© 2026 1+1</p>
        </div>
        <div className="flex flex-wrap gap-x-16 gap-y-8">
          {groups.map((g) => (
            <nav key={g.heading} aria-label={g.heading}>
              <h2 className="text-md font-semibold text-n-1000">{g.heading}</h2>
              <ul className="mt-1">
                {g.links.map((l) => (
                  <li key={l.href}>
                    <Link
                      href={l.href}
                      prefetch={false}
                      className="inline-flex min-h-10 items-center rounded-xs underline-offset-4 hover:text-n-1000 hover:underline focus-visible:outline-2 focus-visible:outline-gold-500 md:min-h-8"
                    >
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>
    </footer>
  );
}
