import { cn } from '@/lib/utils';
import type { PillarStatus } from '@/lib/pillars/types';

import type { IndicatorRow, Lang } from './indicator-rows';

export const STATUS_WORD: Record<Lang, Record<PillarStatus, string>> = {
  es: { healthy: 'En rango', watch: 'Vigilar', warning: 'Revisar', critical: 'Crítico' },
  en: { healthy: 'In range', watch: 'Watch', warning: 'Review', critical: 'Critical' },
};

export const STATUS_INK: Record<PillarStatus, string> = {
  healthy: 'text-n-700',
  watch: 'text-n-1000',
  warning: 'font-semibold text-warning',
  critical: 'font-semibold text-danger',
};

export interface IndicatorTableProps {
  caption: string;
  rows: IndicatorRow[];
  language: Lang;
  /** Etiquetas de los periodos; sin anterior no hay columnas de comparación. */
  period: string;
  previousPeriod: string | null;
}

export function IndicatorTable({ caption, rows, language, period, previousPeriod }: IndicatorTableProps) {
  const es = language === 'es';
  const nd = es ? 'N/D' : 'N/A';
  const reference = es ? 'Referencia' : 'Reference';

  return (
    <table className="tabla table-fixed">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th scope="col" className="w-[58%] md:w-auto">
            {es ? 'Indicador' : 'Indicator'}
          </th>
          <th scope="col" className="cifra max-md:pr-0! md:w-36 lg:w-40">
            {period}
          </th>
          {previousPeriod && (
            <>
              <th scope="col" className="cifra hidden md:table-cell md:w-36 lg:w-40">
                {previousPeriod}
              </th>
              <th scope="col" className="cifra hidden lg:table-cell lg:w-40">
                {es ? 'Cambio' : 'Change'}
              </th>
            </>
          )}
          <th scope="col" className="hidden lg:table-cell lg:w-52">
            <span className="block pl-8">{reference}</span>
          </th>
          <th scope="col" className="hidden md:table-cell md:w-24">
            {es ? 'Estado' : 'Status'}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <th scope="row">
              <span className="font-medium">{r.label}</span>
              <span className="mt-0.5 block text-n-700">{r.detail}</span>
              {/* Lo que en pantallas anchas va en columnas propias. */}
              {previousPeriod && r.previous !== null && (
                <span className="mt-1 block text-xs text-n-700 md:hidden">
                  {previousPeriod}: {r.previous}
                </span>
              )}
              {r.value !== null && r.reference && (
                <span className="mt-1 block text-xs text-n-700 lg:hidden">
                  {reference}: {r.reference}
                </span>
              )}
            </th>
            <td className="cifra max-md:pr-0!">
              <span className={r.value === null ? 'text-n-700' : 'font-semibold text-n-1000'}>
                {r.value ?? nd}
              </span>
              {r.status && (
                <span className={cn('mt-1 block text-xs md:hidden', STATUS_INK[r.status])}>
                  {STATUS_WORD[language][r.status]}
                </span>
              )}
            </td>
            {previousPeriod && (
              <>
                <td className="cifra hidden text-n-700 md:table-cell">
                  {r.previous ?? (r.value === null ? '' : nd)}
                </td>
                <td className="cifra hidden text-n-700 lg:table-cell">{r.change}</td>
              </>
            )}
            <td className="hidden text-n-700 lg:table-cell">
              <span className="block pl-8">{r.reference}</span>
            </td>
            <td className={cn('hidden md:table-cell', r.status && STATUS_INK[r.status])}>
              {r.status && STATUS_WORD[language][r.status]}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
