'use client';

import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';
import { useAncoraView } from '@/hooks/useAncoraView';
import { formatCop } from '@/lib/charts/format';
import type { Language } from '@/lib/i18n/dictionaries';
import { cn } from '@/lib/utils';

/** Diferencia de la ecuación en pesos; `null` si falta alguno de los tres. */
export function equationGap(
  assets: number | null,
  liabilities: number | null,
  equity: number | null,
): number | null {
  if (assets === null || liabilities === null || equity === null) return null;
  // Los tres vienen de centavos: se comparan en centavos para no arrastrar
  // el error binario de restar pesos con decimales.
  const cents = (n: number) => Math.round(n * 100);
  return (cents(assets) - cents(liabilities) - cents(equity)) / 100;
}

/** Con centavos sólo si los hay: un descuadre de $0,40 no puede leerse como $0. */
function formatGap(gap: number, language: Language): string {
  if (Number.isInteger(gap)) return formatCop(gap, language);
  const amount = Math.abs(gap).toLocaleString(language === 'es' ? 'es-CO' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return gap < 0 ? `($${amount})` : `$${amount}`;
}

function Term({ label, value, language }: { label: string; value: number | null; language: Language }) {
  return (
    <span className="whitespace-nowrap">
      <span className="text-bar-muted">{label}</span>{' '}
      <span className="font-semibold text-md">{value === null ? 'N/D' : formatCop(value, language)}</span>
    </span>
  );
}

const Operator = ({ children }: { children: string }) => (
  <span aria-hidden="true" className="text-bar-gold text-xl leading-none">
    {children}
  </span>
);

/**
 * La ecuación patrimonial del último informe, siempre a la vista. Es el sello
 * de 1+1: dice de qué empresa y corte son las cifras y si el balance cuadra.
 */
export function EquationBar() {
  const { language } = useLanguage();
  const { view, loading, failed } = useAncoraView();
  const es = language === 'es';
  const { activos, pasivos, patrimonio } = view.niif;

  if (!view.hasData) {
    return (
      <p className="min-w-0 truncate text-sm text-bar-muted">
        {loading ? (
          es ? 'Buscando el último balance…' : 'Looking for the latest balance…'
        ) : failed ? (
          es ? 'No se pudo leer el último balance' : 'The latest balance could not be read'
        ) : (
          <>
            <span className="hidden sm:inline">{es ? 'Sin balance cargado.' : 'No balance loaded.'} </span>
            <Link href="/workspace/intake" className="font-medium text-bar-fg underline underline-offset-4">
              {es ? 'Subir balance' : 'Upload balance'}
            </Link>
          </>
        )}
      </p>
    );
  }

  const gap = equationGap(activos, pasivos, patrimonio);
  // En un celular la frase completa no cabe junto a la marca y la cuenta.
  const shortStatus =
    gap === null
      ? es ? 'Faltan datos' : 'Missing data'
      : gap === 0
        ? es ? 'Cuadra' : 'Balances'
        : es ? 'No cuadra' : 'Out of balance';
  const status =
    gap === null
      ? es ? 'Faltan datos para comprobar' : 'Not enough data to check'
      : gap === 0
        ? es ? 'Cuadra, diferencia 0' : 'Balances, difference 0'
        : `${es ? 'No cuadra, diferencia' : 'Out of balance by'} ${formatGap(gap, language)}`;

  return (
    <div
      role="group"
      aria-label={es ? 'Ecuación patrimonial del último informe' : 'Accounting equation of the latest report'}
      className="flex min-w-0 flex-1 items-center gap-4 text-sm tabular-nums"
    >
      <span className="hidden xl:flex items-center gap-4">
        <Term label={es ? 'Activo' : 'Assets'} value={activos} language={language} />
        <Operator>=</Operator>
        <Term label={es ? 'Pasivo' : 'Liabilities'} value={pasivos} language={language} />
        <Operator>+</Operator>
        <Term label={es ? 'Patrimonio' : 'Equity'} value={patrimonio} language={language} />
      </span>
      <span
        className={cn(
          'truncate rounded-xs px-2.5 py-1 font-semibold text-bar-fg',
          gap === null ? 'border border-bar-muted/50' : gap === 0 ? 'bg-bar-ok' : 'bg-bar-bad',
        )}
      >
        <span className="sm:hidden">{shortStatus}</span>
        <span className="hidden sm:inline">{status}</span>
      </span>
      <span className="ml-auto hidden 2xl:inline truncate text-bar-muted">
        {[view.meta.empresa, view.meta.periodoActual].filter(Boolean).join(', ')}
      </span>
    </div>
  );
}
