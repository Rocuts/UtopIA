'use client';

import { cn } from '@/lib/utils';
import {
  createContext,
  forwardRef,
  useContext,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { GlassPanel } from './GlassPanel';

/**
 * Superficie con borde, sin sombra ni brillo. Úsala para un bloque que de
 * verdad es una unidad aparte; una lista de datos va en tabla (`.tabla`), no en
 * tarjetas. `glass`, `solid` y `bordered` son nombres heredados.
 */
export type CardVariant = 'default' | 'glass' | 'solid' | 'bordered';
export type CardHover = 'lift' | 'glow' | 'none';
export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  /** Base variant only: enables hover tint on the GlassPanel */
  hoverEffect?: boolean;
  /** Base variant only: renders with shadow-sm */
  elevated?: boolean;
  /** Elite variants only: toggles pointer/keyboard affordance */
  interactive?: boolean;
  /** Elite variants only: hover behavior (lift/glow/none) */
  hover?: CardHover;
  /** Elite variants only: padding scale (none/sm/md/lg). Base uses fixed padding. */
  padding?: CardPadding;
  children?: ReactNode;
}

const ELITE_VARIANT_CLASSES: Record<Exclude<CardVariant, 'default'>, string> = {
  glass: 'glass-elite text-n-900',
  solid: 'bg-n-50 border border-n-200 rounded-lg text-n-900',
  bordered: 'bg-n-0 border border-n-200 rounded-lg text-n-900',
};

const ELITE_PADDING_CLASSES: Record<CardPadding, string> = {
  none: 'p-0',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

const CardVariantContext = createContext<CardVariant>('default');

const CardBase = forwardRef<HTMLDivElement, CardProps>(
  (
    {
      className,
      children,
      variant = 'default',
      hoverEffect = true,
      elevated = false,
      interactive = false,
      hover = 'lift',
      padding = 'md',
      onClick,
      ...props
    },
    ref,
  ) => {
    // Base (landing) path — identical to the pre-merge Card.tsx wrapping GlassPanel.
    if (variant === 'default') {
      return (
        <CardVariantContext.Provider value={variant}>
          <GlassPanel
            ref={ref}
            hoverEffect={hoverEffect}
            elevated={elevated}
            onClick={onClick}
            className={cn('p-5 flex flex-col gap-4', className)}
            {...props}
          >
            {children}
          </GlassPanel>
        </CardVariantContext.Provider>
      );
    }

    // Elite path — visuals ported from EliteCard, including the motion affordance
    // when interactive or onClick is wired.
    const isInteractive = interactive || Boolean(onClick);
    const effectiveHover = isInteractive ? hover : 'none';

    const hoverClasses =
      effectiveHover === 'none' ? '' : 'transition-colors duration-150 hover:border-n-500';

    const interactiveClasses = isInteractive
      ? cn(
          'cursor-pointer',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 focus-visible:ring-offset-2 focus-visible:ring-offset-n-0',
        )
      : '';

    if (isInteractive) {
      return (
        <CardVariantContext.Provider value={variant}>
          <div
            ref={ref}
            role={onClick ? 'button' : undefined}
            tabIndex={onClick ? 0 : undefined}
            onClick={onClick}
            onKeyDown={(e) => {
              if (!onClick) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                (onClick as unknown as () => void)();
              }
            }}
            className={cn(
              'relative',
              ELITE_VARIANT_CLASSES[variant],
              ELITE_PADDING_CLASSES[padding],
              hoverClasses,
              interactiveClasses,
              className,
            )}
            {...props}
          >
            {children}
          </div>
        </CardVariantContext.Provider>
      );
    }

    return (
      <CardVariantContext.Provider value={variant}>
        <div
          ref={ref}
          className={cn(
            'relative',
            ELITE_VARIANT_CLASSES[variant],
            ELITE_PADDING_CLASSES[padding],
            className,
          )}
          {...props}
        >
          {children}
        </div>
      </CardVariantContext.Provider>
    );
  },
);
CardBase.displayName = 'Card';

// Subcomponents adapt their styling based on the parent Card's variant.
const CardHeader = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...rest }, ref) => {
    const variant = useContext(CardVariantContext);
    if (variant === 'default') {
      return (
        <div ref={ref} className={cn('pb-4 border-b border-n-200', className)} {...rest}>
          {children}
        </div>
      );
    }
    return (
      <div
        ref={ref}
        className={cn(
          'pb-4 mb-4 border-b border-n-200',
          'font-heading text-lg leading-tight text-n-1000',
          className,
        )}
        {...rest}
      >
        {children}
      </div>
    );
  },
);
CardHeader.displayName = 'Card.Header';

const CardBody = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...rest }, ref) => {
    const variant = useContext(CardVariantContext);
    if (variant === 'default') {
      return (
        <div ref={ref} className={cn('py-4', className)} {...rest}>
          {children}
        </div>
      );
    }
    return (
      <div ref={ref} className={cn('text-base leading-relaxed text-n-800', className)} {...rest}>
        {children}
      </div>
    );
  },
);
CardBody.displayName = 'Card.Body';

const CardFooter = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...rest }, ref) => {
    const variant = useContext(CardVariantContext);
    if (variant === 'default') {
      return (
        <div ref={ref} className={cn('pt-4 border-t border-n-200', className)} {...rest}>
          {children}
        </div>
      );
    }
    return (
      <div
        ref={ref}
        className={cn(
          'pt-4 mt-4 border-t border-n-200',
          'flex items-center justify-end gap-2',
          className,
        )}
        {...rest}
      >
        {children}
      </div>
    );
  },
);
CardFooter.displayName = 'Card.Footer';

const Card = Object.assign(CardBase, {
  Header: CardHeader,
  Body: CardBody,
  Footer: CardFooter,
});

export { Card };
