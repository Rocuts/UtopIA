'use client';

import { useLanguage } from '@/context/LanguageContext';

export function Services() {
  const s = useLanguage().t.services;
  return (
    <section
      id="que-hace"
      className="mx-auto grid max-w-[1240px] gap-x-16 gap-y-8 px-5 py-20 md:px-8 md:py-28 lg:grid-cols-[20rem_minmax(0,1fr)]"
    >
      <h2 className="font-heading text-4xl leading-tight text-balance text-n-1000">{s.title}</h2>
      <ul className="border-t border-n-900">
        {s.items.map((item) => (
          <li
            key={item.task}
            className="grid gap-x-8 gap-y-2 border-b border-n-200 py-5 md:grid-cols-[15rem_minmax(0,1fr)]"
          >
            <h3 className="text-lg leading-snug font-semibold text-n-1000">{item.task}</h3>
            <div className="text-md leading-normal">
              <p className="text-n-800">{item.result}</p>
              <p className="mt-1.5 text-n-700">
                {s.needs}: {item.needs}.
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
