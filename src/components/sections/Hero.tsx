'use client';

import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';
import { formatPesosInteger } from '@/lib/format/cop';

const FOCO_FRANJA =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bar-gold';

/**
 * Ejemplo ficticio con la forma de la conciliación del producto. Equipos por
 * 120 millones: tres años de vida útil contable y 20 % anual fiscal (art. 137).
 */
const EXAMPLE = [
  { key: 'depreciation', book: 40_000_000, tax: 24_000_000, temporary: true, norm: 'Art. 137 E.T.' },
  { key: 'receivables', book: 18_000_000, tax: 12_000_000, temporary: true, norm: 'Art. 145 E.T.' },
  { key: 'bankTax', book: 9_400_000, tax: 4_700_000, temporary: false, norm: 'Art. 115 E.T.' },
  { key: 'fines', book: 3_200_000, tax: 0, temporary: false, norm: 'Art. 105 E.T.' },
] as const;

const sum = (rows: readonly { book: number; tax: number }[], pick: (r: { book: number; tax: number }) => number) =>
  rows.reduce((acc, r) => acc + pick(r), 0);
const difference = (r: { book: number; tax: number }) => r.book - r.tax;
const DEFERRED_TAX = (sum(EXAMPLE.filter((r) => r.temporary), difference) * 35) / 100;

export function Hero() {
  const h = useLanguage().t.hero;

  return (
    <>
      <section className="bg-bar text-bar-fg">
        <div className="mx-auto max-w-[1240px] px-5 pt-14 pb-32 md:px-8 md:pt-20 md:pb-36">
          <h1
            className="max-w-[15ch] font-heading text-balance"
            style={{ fontSize: 'clamp(2.75rem, 7vw, 5.75rem)', lineHeight: 0.98, letterSpacing: '-0.045em' }}
          >
            {h.title}
          </h1>
          <div className="mt-8 flex flex-wrap items-end justify-between gap-x-12 gap-y-7">
            <p className="max-w-[52ch] text-lg leading-normal text-bar-muted md:text-xl">{h.lead}</p>
            <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
              <Link
                href="/workspace/intake"
                className={`inline-flex h-12 items-center rounded-md bg-bar-gold px-6 text-md font-semibold text-black transition-colors hover:bg-bar-fg ${FOCO_FRANJA}`}
              >
                {h.upload}
              </Link>
              <a
                href="#comprobaciones"
                className={`inline-flex h-12 items-center rounded-xs text-md font-medium underline underline-offset-4 ${FOCO_FRANJA}`}
              >
                {h.seeChecks}
              </a>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="ejemplo" className="mx-auto -mt-20 max-w-[1240px] px-5 md:px-8">
        <div className="rounded-xl border border-n-300 bg-n-0 px-5 pt-6 pb-5 md:px-8 md:pt-7">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 id="ejemplo" className="font-heading text-xl text-n-1000">{h.exampleTitle}</h2>
            <p className="text-sm text-n-700">{h.exampleNote}</p>
          </div>
          <div
            role="region"
            aria-labelledby="ejemplo"
            tabIndex={0}
            className="mt-4 overflow-x-auto focus-visible:outline-2 focus-visible:outline-gold-500"
          >
            <table className="tabla min-w-[760px]">
              <thead>
                <tr>
                  <th scope="col">{h.concept}</th>
                  <th scope="col" className="cifra">{h.book}</th>
                  <th scope="col" className="cifra">{h.tax}</th>
                  <th scope="col" className="cifra">{h.difference}</th>
                  <th scope="col"><span className="pl-6">{h.kind}</span></th>
                  <th scope="col">{h.norm}</th>
                </tr>
              </thead>
              <tbody>
                {EXAMPLE.map((r) => (
                  <tr key={r.key}>
                    <th scope="row">{h.exampleRows[r.key]}</th>
                    <td className="cifra">{formatPesosInteger(r.book)}</td>
                    <td className="cifra">{formatPesosInteger(r.tax)}</td>
                    <td className="cifra">{formatPesosInteger(difference(r))}</td>
                    <td><span className="pl-6">{r.temporary ? h.temporary : h.permanent}</span></td>
                    <td className="whitespace-nowrap">{r.norm}</td>
                  </tr>
                ))}
                <tr className="total">
                  <th scope="row">{h.total}</th>
                  <td className="cifra">{formatPesosInteger(sum(EXAMPLE, (r) => r.book))}</td>
                  <td className="cifra">{formatPesosInteger(sum(EXAMPLE, (r) => r.tax))}</td>
                  <td className="cifra">{formatPesosInteger(sum(EXAMPLE, difference))}</td>
                  <td colSpan={2} />
                </tr>
                <tr>
                  <th scope="row">{h.deferred}</th>
                  <td colSpan={2} />
                  <td className="cifra">{formatPesosInteger(DEFERRED_TAX)}</td>
                  <td><span className="pl-6">{h.deferredHow}</span></td>
                  <td className="whitespace-nowrap">Art. 240 E.T., NIC 12</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}
