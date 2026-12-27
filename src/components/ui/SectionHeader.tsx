import { cn } from '@/lib/utils';
import type { HTMLAttributes, ReactNode } from 'react';

/**
 * Encabezado de pantalla o de sección: título, una frase que lo explica y las
 * acciones. Sin antetítulo ni adornos.
 */
export interface SectionHeaderProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  titleAs?: 'h1' | 'h2' | 'h3';
}

const TITLE_SIZE = { h1: 'text-3xl md:text-4xl', h2: 'text-xl', h3: 'text-lg' } as const;

export function SectionHeader({
  title,
  subtitle,
  actions,
  titleAs: TitleTag = 'h2',
  className,
  ...rest
}: SectionHeaderProps) {
  return (
    <header
      className={cn('flex flex-wrap items-start justify-between gap-x-6 gap-y-3', className)}
      {...rest}
    >
      <div className="min-w-0">
        <TitleTag className={cn('font-heading leading-display text-n-1000', TITLE_SIZE[TitleTag])}>
          {title}
        </TitleTag>
        {subtitle != null && (
          <p className="mt-2 max-w-2xl text-md leading-body text-n-700">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
