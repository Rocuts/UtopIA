'use client';

import Link from 'next/link';
import { ENLACE_PRIMARIO, ENLACE_SECUNDARIO } from '@/components/privacy/estilos';
import { useLanguage } from '@/context/LanguageContext';
import { useModoSinBase } from '@/context/ModoSinBaseContext';

export function CTA() {
  const { cta, hero } = useLanguage().t;
  const sinBase = useModoSinBase();
  return (
    <section className="mx-auto max-w-[1240px] px-5 pb-24 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6 border-t border-n-900 pt-8">
        <div>
          <h2 className="font-heading text-3xl leading-tight text-n-1000">{cta.title}</h2>
          <p className="mt-2 text-lg leading-normal text-n-700">{cta.desc}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/workspace/intake" className={ENLACE_PRIMARIO}>{hero.upload}</Link>
          {!sinBase && (
            <Link href="/login?mode=signup" className={ENLACE_SECUNDARIO}>{cta.signUp}</Link>
          )}
        </div>
      </div>
    </section>
  );
}
