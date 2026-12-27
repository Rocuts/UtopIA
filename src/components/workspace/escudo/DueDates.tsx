'use client';

/** Próximos vencimientos DIAN calculados con el último dígito del NIT. */

import type {
  CalendarioDian,
  VencimientoDian,
} from '@/lib/agents/financial/escudo-survival/fiscal-anchor/types';
import { dict } from '@/lib/i18n/dictionaries';
import { cn } from '@/lib/utils';
import { cop, longDate, STACKED, type Lang } from './report-ui';

const ESTADO_INK: Record<VencimientoDian['estado'], string> = {
  vencido: 'font-semibold text-danger',
  proximo: 'font-semibold text-danger',
  pendiente: 'text-n-800',
  verificar: 'text-n-800',
};

export function DueDates({
  calendar,
  language,
}: {
  calendar: CalendarioDian;
  language: Lang;
}) {
  const t = dict[language].elite.areas.escudo.fiscalAnchor;
  const days = (n: number) => (n < 0 ? '' : t.daysLeft.replace('{n}', String(n)));
  return (
    <section aria-labelledby="vencimientos-dian">
      <h2 id="vencimientos-dian" className="font-heading text-xl leading-display text-n-1000">
        {t.dueDates}
      </h2>
      <p className="mt-1.5 text-sm text-n-700">{t.dueDatesNote.replace('{nit}', calendar.nit)}</p>
      <div className="mt-3 overflow-x-auto">
        <table className={cn('tabla sm:min-w-[48rem]', STACKED)}>
          <thead>
            <tr>
              <th scope="col">{t.obligation}</th>
              <th scope="col">{t.dueDate}</th>
              <th scope="col">{t.status}</th>
              <th scope="col" className="cifra">{t.estimatedValue}</th>
            </tr>
          </thead>
          <tbody>
            {calendar.vencimientos.map((v) => (
              <tr key={v.obligacion + v.proximoVencimiento}>
                <th scope="row" className="max-w-xl">
                  <span className="font-semibold">{v.obligacion}</span>
                  <span className="mt-0.5 block text-n-700">{v.norma}</span>
                </th>
                <td data-label={t.dueDate} className="whitespace-nowrap">
                  {longDate(v.proximoVencimiento, language)}
                  <span className="block text-n-700">{days(v.diasRestantes)}</span>
                </td>
                <td data-label={t.status} className={cn('whitespace-nowrap', ESTADO_INK[v.estado])}>{t.estados[v.estado]}</td>
                <td data-label={t.estimatedValue} className="cifra">{cop(v.valorEstimado, language)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
