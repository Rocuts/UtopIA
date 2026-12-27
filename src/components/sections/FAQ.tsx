'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ENLACE } from '@/components/privacy/estilos';
import { CaretDownIcon } from '@/components/ui/icons';
import { useLanguage } from '@/context/LanguageContext';

function Question({ q, children }: { q: string; children: ReactNode }) {
  return (
    <details className="group border-b border-n-200">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-medium text-n-1000 focus-visible:outline-2 focus-visible:outline-gold-500 [&::-webkit-details-marker]:hidden">
        {q}
        <CaretDownIcon
          size={18}
          aria-hidden="true"
          className="shrink-0 text-n-700 transition-transform duration-150 group-open:rotate-180"
        />
      </summary>
      <p className="max-w-[68ch] pb-6 text-md leading-relaxed text-n-700">{children}</p>
    </details>
  );
}

export function FAQ() {
  const f = useLanguage().t.faq;
  return (
    <section id="faq" className="mx-auto max-w-[1240px] px-5 py-20 md:px-8 md:py-24">
      <div className="max-w-3xl">
        <h2 className="font-heading text-4xl leading-tight text-n-1000">{f.title}</h2>
        <div className="mt-6 border-t border-n-900">
          {f.items.map((item) => (
            <Question key={item.q} q={item.q}>{item.a}</Question>
          ))}
          <Question q={f.privacyQ}>
            {f.privacyBefore}
            <Link href="/privacidad" className={ENLACE}>{f.privacyLink}</Link>
            {f.privacyAfter}
          </Question>
        </div>
      </div>
    </section>
  );
}
