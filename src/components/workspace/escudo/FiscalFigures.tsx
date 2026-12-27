'use client';

/**
 * Cifras fiscales F01–F10 en tabla y, a la derecha, de dónde sale la elegida:
 * cuentas, operación, regla y el soporte que falta. No calcula ninguna cifra:
 * lee las del último informe. Los saldos por cuenta no viajan en él, así que no
 * se muestran.
 */

import { useRef, useState } from 'react';
import Link from 'next/link';

import { dict } from '@/lib/i18n/dictionaries';
import type { AncoraView } from '@/lib/ancora/ancora-view';
import type { FiscalAnchorBlock } from '@/lib/agents/financial/escudo-survival/fiscal-anchor/types';
import { cn } from '@/lib/utils';
import { cop, FOCUS, LINK, longDate, nd, Notice, pct, type Lang } from './report-ui';

const MONEY_KEYS = ['f01', 'f02', 'f03', 'f04', 'f05', 'f06', 'f07', 'f08'] as const;
type MoneyKey = (typeof MONEY_KEYS)[number];
export type FigureKey = MoneyKey | 'f09' | 'f10' | 'saldo';

export const ALL_FIGURES: readonly FigureKey[] = [...MONEY_KEYS, 'f09', 'f10', 'saldo'];

type Figures = Record<MoneyKey, string | null> & { f09: number | null; f10: number | null };

/** Operación que da la cifra, con cifras que ya están en la tabla. */
const PARTS: Partial<Record<FigureKey, readonly FigureKey[]>> = {
  f02: ['f01'],
  f04: ['f02', 'f03'],
  f10: ['f03', 'f02'],
};

/** Alerta del informe que explica cada cifra. */
const ALERT_OF: Partial<Record<FigureKey, FiscalAnchorBlock['alertas'][number]['codigo']>> = {
  f04: 'SALDO_A_FAVOR',
  f07: 'ICA_ESTIMACION_SIN_CIIU',
  f09: 'A5_SIN_PROVISION',
  f10: 'F10_BAJA',
};

/** Cifras cuyo soporte se prepara en Análisis fiscal. */
const NEEDS_ANALYSIS: ReadonlySet<FigureKey> = new Set(['f01', 'f02', 'f04', 'saldo']);

/**
 * Cifras del bloque fiscal o, si el informe no lo trae, las de la vista (pesos).
 * F09 y F10 llegan en 0 cuando su base no es positiva: ahí no hay porcentaje.
 */
export function readFigures(anchor: FiscalAnchorBlock | undefined, view: AncoraView | undefined): Figures {
  const fiscal = view?.hasData ? view.fiscal : undefined;
  const fromView = (v: number | null | undefined) =>
    v == null || !Number.isFinite(v) ? null : String(Math.round(v * 100));
  const money = Object.fromEntries(
    MONEY_KEYS.map((k) => [k, anchor ? anchor[k] : fromView(fiscal?.[k])]),
  ) as Record<MoneyKey, string | null>;
  const positive = (cents: string | null) => cents !== null && Number(cents) > 0;
  const ratio = anchor ?? fiscal;
  return {
    ...money,
    f09: positive(money.f01) ? (ratio?.f09 ?? null) : null,
    f10: positive(money.f02) ? (ratio?.f10 ?? null) : null,
  };
}

export function FiscalFigures({
  anchor,
  view,
  language,
  keys = ALL_FIGURES,
  loading = false,
  title,
}: {
  anchor: FiscalAnchorBlock | undefined;
  view?: AncoraView;
  language: Lang;
  keys?: readonly FigureKey[];
  loading?: boolean;
  /** Título de la tabla cuando la pantalla trata de otra cosa. */
  title?: string;
}) {
  const t = dict[language].elite.areas.escudo.fiscalAnchor;
  const [selected, setSelected] = useState<FigureKey>(keys[0]);
  const panelRef = useRef<HTMLElement>(null);

  const figures = readFigures(anchor, view);
  const hasFigures = Boolean(anchor) || Boolean(view?.hasData);
  const code = (k: FigureKey) => (k === 'saldo' ? '' : k.toUpperCase());
  const display = (k: FigureKey) => {
    if (loading) return '…';
    if (k === 'saldo') return nd(language);
    return k === 'f09' || k === 'f10' ? pct(figures[k], language) : cop(figures[k], language);
  };

  const choose = (k: FigureKey) => {
    setSelected(k);
    // En pantallas angostas el detalle queda debajo de la tabla: se lleva a la vista.
    if (!window.matchMedia('(min-width: 1280px)').matches) {
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: 'nearest' }));
    }
  };

  const def = t[selected];
  const parts = PARTS[selected] ?? [];
  const alertCode = ALERT_OF[selected];
  const alert = alertCode && anchor?.alertas.some((a) => a.codigo === alertCode) ? t.alertas[alertCode] : null;
  const dueDates = anchor?.calendarioDian.vencimientos.filter((v) => v.baseCcv.toLowerCase() === selected) ?? [];
  const missingRatio =
    hasFigures && !loading && ((selected === 'f09' && figures.f09 === null) || (selected === 'f10' && figures.f10 === null));

  return (
    <div className="grid items-start gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_23rem]">
      <div className="min-w-0">
        {title && <h2 className="mb-2 font-heading text-xl leading-display text-n-1000">{title}</h2>}
        <table className="tabla" aria-busy={loading || undefined}>
          <caption className="sr-only">{t.tableLabel}</caption>
          <thead>
            <tr>
              <th scope="col" className="hidden w-14 pl-2! sm:table-cell">{t.colCode}</th>
              <th scope="col" className="pl-2! sm:pl-0!">{t.colConcept}</th>
              <th scope="col" className="hidden md:table-cell">{t.colSource}</th>
              <th scope="col" className="cifra pr-2!">{t.colValue}</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr
                key={k}
                onClick={() => choose(k)}
                className={cn('cursor-pointer', k === selected ? 'activa' : 'hover:bg-n-50')}
              >
                <td className="hidden pl-2! text-n-700 sm:table-cell">{code(k)}</td>
                <th scope="row" className="py-0! pl-2! sm:pl-0!">
                  <button
                    type="button"
                    aria-pressed={k === selected}
                    aria-controls="cifra-detalle"
                    onClick={(e) => {
                      e.stopPropagation();
                      choose(k);
                    }}
                    className={cn('min-h-10 w-full py-2 text-left font-medium text-n-1000', FOCUS)}
                  >
                    {t[k].title}
                  </button>
                </th>
                <td className="hidden text-n-700 md:table-cell">{t[k].norma}</td>
                <td className="cifra pr-2! font-semibold text-n-1000">{display(k)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <aside
        id="cifra-detalle"
        ref={panelRef}
        aria-live="polite"
        aria-labelledby="cifra-detalle-titulo"
        className="scroll-mt-4 rounded-md border border-n-200 bg-n-50 p-5 xl:sticky xl:top-6"
      >
        <h2 id="cifra-detalle-titulo" className="font-heading text-xl leading-display text-n-1000">
          {def.title}
        </h2>
        <p className="mt-2 text-2xl font-semibold tabular-nums text-n-1000">{display(selected)}</p>
        <p className="mt-2 text-sm leading-body text-n-800">{def.description}</p>
        {missingRatio && (
          <p className="mt-2 text-sm leading-body text-n-800">
            {selected === 'f09' ? dict[language].elite.dataStatus.escudo.effectiveRateReason : t.f10Reason}
          </p>
        )}

        <dl className="mt-5 border-t border-n-300 text-sm">
          <Row label={t.accounts}>{def.cuentas}</Row>
          {parts.map((k) => (
            <Row key={k} label={`${code(k)} ${t[k].title}`} figure>
              {display(k)}
            </Row>
          ))}
          <Row label={t.rule}>{def.norma}</Row>
          {dueDates.map((v) => (
            <Row key={v.obligacion + v.proximoVencimiento} label={v.obligacion}>
              {`${longDate(v.proximoVencimiento, language)}, ${t.estados[v.estado].toLowerCase()}`}
            </Row>
          ))}
        </dl>

        {alert && <p className="mt-4 text-sm leading-body text-n-1000">{alert}</p>}

        <div className="mt-5">
          <Notice title={t.missing}>
            <p>{def.falta}</p>
            {NEEDS_ANALYSIS.has(selected) && (
              <Link href="/workspace/escudo/agente-fiscal" className={cn('inline-block', LINK)}>
                {t.openAnalysis}
              </Link>
            )}
          </Notice>
        </div>
      </aside>
    </div>
  );
}

function Row({ label, children, figure = false }: { label: string; children: React.ReactNode; figure?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-5 border-b border-n-200 py-2.5">
      <dt className="min-w-0 text-n-700">{label}</dt>
      <dd className={cn('text-right text-n-1000', figure && 'whitespace-nowrap font-semibold tabular-nums')}>{children}</dd>
    </div>
  );
}
