'use client';

/**
 * Indicadores macro con procedencia por campo.
 *
 * Sólo pinta lo que devuelve /api/macro/current: valor, vigencia y fuente de
 * CADA campo, o N/D con motivo. No publica proyecciones ni recomendaciones
 * (auditoría valoracion-02).
 */
import type { MacroFactors, MacroIndicator, MacroSource } from '@/lib/pillars/types';
import type { Dictionary } from '@/lib/i18n/dictionaries';
import { AreaTable } from './AreaTable';

export type MacroViewState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; data: MacroFactors };

interface Props {
  state: MacroViewState;
  language: 'es' | 'en';
  t: Dictionary['elite']['dataStatus'];
}

function formatDate(iso: string | null, language: 'es' | 'en'): string | null {
  if (!iso) return null;
  const d = new Date(iso.length === 7 ? `${iso}-01T00:00:00` : iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(language === 'es' ? 'es-CO' : 'en-US', {
    day: iso.length === 7 ? undefined : 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function formatValue(field: 'trm' | 'ipc' | 'tasa', v: number, language: 'es' | 'en'): string {
  const locale = language === 'es' ? 'es-CO' : 'en-US';
  if (field === 'trm') {
    return `$${v.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${(v * 100).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

export function MacroIndicatorsView({ state, language, t }: Props) {
  const m = t.macro;

  if (state.status === 'loading') {
    return <p role="status" className="text-md text-n-700">{m.loading}</p>;
  }
  if (state.status === 'error') {
    return (
      <p role="status" className="max-w-2xl rounded-md bg-notice px-4 py-3 text-md text-n-1000">
        {m.error}
      </p>
    );
  }

  const source: Record<MacroSource, string> = {
    superfinanciera: m.sourceSuperfinanciera,
    dane: m.sourceDane,
    banrep: m.sourceBanrep,
  };
  const indicators: Array<{ key: 'trm' | 'ipc' | 'tasa'; label: string; ind: MacroIndicator }> = [
    { key: 'trm', label: m.trm, ind: state.data.trm },
    { key: 'ipc', label: m.ipc, ind: state.data.ipc },
    { key: 'tasa', label: m.tasa, ind: state.data.tasaBanRep },
  ];

  return (
    <AreaTable
      caption={m.title}
      columns={[m.indicator, m.value, m.asOf, m.source]}
      rows={indicators.map(({ key, label, ind }) => {
        const asOf = formatDate(ind.asOf, language);
        const fetched = formatDate(ind.fetchedAt, language);
        const src = ind.source && source[ind.source];
        return {
          id: key,
          testId: `macro-${key}`,
          name: label,
          value: ind.value === null ? t.notAvailable : formatValue(key, ind.value, language),
          tone: ind.value === null ? 'muted' : undefined,
          cells: [
            asOf || ind.stale ? (
              <>
                {asOf}
                {ind.stale && <span className="block text-n-1000">{m.stale}</span>}
              </>
            ) : null,
            src || (ind.value === null && ind.reason) ? (
              <>
                {src}
                {src && fetched && <span className="block">{m.fetchedAt}: {fetched}</span>}
                {ind.value === null && (src ? <span className="block">{ind.reason}</span> : ind.reason)}
              </>
            ) : null,
          ],
        };
      })}
    />
  );
}
