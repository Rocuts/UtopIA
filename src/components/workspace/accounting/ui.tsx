'use client';

/** Piezas comunes de las pantallas de contabilidad. */
import type { ReactNode } from 'react';
import Link from 'next/link';
import { Badge, type StatusLevel } from '@/components/ui/Badge';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';
import type { EntryStatus } from './entry-status';
import { periodName, type AccountingPeriod } from './periods';

const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 focus-visible:ring-offset-2 focus-visible:ring-offset-n-0';

export const controlClass = cn(
  'h-10 w-full rounded-md border border-n-400 bg-n-0 px-3 text-sm text-n-1000',
  'placeholder:text-n-600 hover:border-n-600 disabled:cursor-not-allowed disabled:opacity-60',
  FOCUS,
);

const LINK_VARIANT = {
  primary: 'bg-n-900 text-n-0 hover:bg-n-1000',
  secondary: 'border border-n-400 bg-n-0 text-n-1000 hover:border-n-700',
};

/** Enlace con forma de botón (mismas medidas que `Button`). */
export function LinkButton({
  href,
  variant = 'secondary',
  children,
}: {
  href: string;
  variant?: keyof typeof LINK_VARIANT;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        'inline-flex h-10 items-center justify-center whitespace-nowrap rounded-md px-4 text-sm font-semibold transition-colors duration-150',
        FOCUS,
        LINK_VARIANT[variant],
      )}
    >
      {children}
    </Link>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={cn('rounded-xs font-semibold text-n-1000 underline underline-offset-4', FOCUS)}
    >
      {children}
    </Link>
  );
}

export function Page({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 pt-8 pb-20 md:px-9">
      <SectionHeader titleAs="h1" title={title} subtitle={subtitle} actions={actions} />
      <div className="mt-6">{children}</div>
    </div>
  );
}

/** Campo con etiqueta visible. `htmlFor` es el id del control que recibe. */
export function Field({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1 block text-xs font-medium text-n-700">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-n-700">{hint}</p>}
    </div>
  );
}

/** Aviso que hay que atender, con la acción que lo resuelve. */
export function Notice({
  children,
  action,
  alert = false,
}: {
  children: ReactNode;
  action?: ReactNode;
  alert?: boolean;
}) {
  return (
    <div
      role={alert ? 'alert' : undefined}
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-md bg-notice px-4 py-3 text-sm leading-body text-n-1000"
    >
      <div className="min-w-0 max-w-3xl">{children}</div>
      {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
    </div>
  );
}

export function LoadingRows({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" className="space-y-2">
      <span className="sr-only">{label}</span>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} aria-hidden="true" className="h-9 rounded-xs bg-n-100 motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

/**
 * Contenedor de tabla larga. Con ancho suficiente la página es la que se
 * desplaza y el encabezado queda fijo arriba; en angosto, la tabla se desplaza
 * de lado dentro de su caja.
 */
export function TableScroll({ children }: { children: ReactNode }) {
  return (
    <div className="@container">
      <div className="relative overflow-x-auto @4xl:overflow-visible [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-n-0">
        {children}
      </div>
    </div>
  );
}

const ENTRY_TONE: Record<EntryStatus, StatusLevel> = {
  draft: 'neutral',
  posted: 'success',
  reversed: 'warning',
  voided: 'danger',
};

export function EntryStatusBadge({ status }: { status: EntryStatus }) {
  const { t } = useLanguage();
  return (
    <Badge variant="status" status={ENTRY_TONE[status]}>
      {t.accounting.status[status]}
    </Badge>
  );
}

const PERIOD_TONE: Record<AccountingPeriod['status'], StatusLevel> = {
  open: 'success',
  closed: 'neutral',
  locked: 'neutral',
};

export function PeriodStatusBadge({ status }: { status: AccountingPeriod['status'] }) {
  const { t } = useLanguage();
  return (
    <Badge variant="status" status={PERIOD_TONE[status]}>
      {t.accounting.periodStatus[status]}
    </Badge>
  );
}

/** Opciones de un selector de periodo, por año (el último primero); el que no está abierto lo dice. */
export function PeriodOptions({ periods }: { periods: AccountingPeriod[] }) {
  const { t, language } = useLanguage();
  const option = (p: AccountingPeriod) => (
    <option key={p.id} value={p.id}>
      {periodName(p, language)}
      {p.status === 'open' ? '' : ` (${t.accounting.periodStatus[p.status].toLowerCase()})`}
    </option>
  );
  const years = [...new Set(periods.map((p) => p.year))].sort((a, b) => b - a);
  if (years.length < 2) return <>{periods.map(option)}</>;
  return (
    <>
      {years.map((year) => (
        <optgroup key={year} label={String(year)}>
          {periods.filter((p) => p.year === year).map(option)}
        </optgroup>
      ))}
    </>
  );
}
