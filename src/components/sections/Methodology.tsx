'use client';

import { useLanguage } from '@/context/LanguageContext';

/** Cada fila es una regla que corre en código (curator-rules, niif-json-validator). */
export function Methodology() {
  const m = useLanguage().t.methodology;
  return (
    <section id="comprobaciones" aria-labelledby="titulo-comprobaciones" className="border-y border-n-200 bg-n-50">
      <div className="mx-auto max-w-[1240px] px-5 py-20 md:px-8">
        <h2 id="titulo-comprobaciones" className="font-heading text-4xl leading-tight text-n-1000">
          {m.title}
        </h2>
        <p className="mt-4 max-w-[70ch] text-lg leading-normal text-n-700">{m.desc}</p>
        <div
          role="region"
          aria-labelledby="titulo-comprobaciones"
          tabIndex={0}
          className="mt-8 overflow-x-auto focus-visible:outline-2 focus-visible:outline-gold-500"
        >
          <table className="tabla min-w-[860px]">
            <thead>
              <tr>
                <th scope="col" className="w-[32%]">{m.rule}</th>
                <th scope="col" className="w-[18%]">{m.accounts}</th>
                <th scope="col" className="w-[24%]">{m.norm}</th>
                <th scope="col">{m.failure}</th>
              </tr>
            </thead>
            <tbody>
              {m.rows.map((r) => (
                <tr key={r.rule}>
                  <th scope="row"><span className="font-medium">{r.rule}</span></th>
                  <td>{r.accounts}</td>
                  <td>{r.norm}</td>
                  <td>{r.failure}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-6 max-w-[80ch] text-md leading-normal text-n-700">{m.note}</p>
      </div>
    </section>
  );
}
