'use client';

import { cn } from '@/lib/utils';
import { AnimatePresence, motion } from 'motion/react';
import { useLanguage } from '@/context/LanguageContext';
import { focusableElements, trapTabKey } from '@/hooks/useFocusTrap';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { XIcon } from '@/components/ui/icons';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';

/**
 * GlassModal — diálogo modal: una hoja sobre un velo. El nombre es histórico;
 * ya no usa vidrio.
 *
 * Behaviors:
 *  - ESC to close
 *  - optional click-on-backdrop to close (`dismissOnBackdrop`, default true)
 *  - body scroll lock while open
 *  - focus trap: focus first focusable on mount, restore focus on unmount
 *  - ARIA: role="dialog", aria-modal, labelled by title when provided
 *  - Respects prefers-reduced-motion
 */

export type GlassModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

export interface GlassModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  size?: GlassModalSize;
  dismissOnBackdrop?: boolean;
  showCloseButton?: boolean;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
  panelClassName?: string;
  /**
   * Optional explicit aria-label. Needed only when there is no `title`: any
   * title, string or JSX, already names the dialog.
   */
  ariaLabel?: string;
}

const SIZE_CLASSES: Record<GlassModalSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  full: 'max-w-[min(96vw,1200px)]',
};

export function GlassModal({
  open,
  onClose,
  title,
  description,
  size = 'md',
  dismissOnBackdrop = true,
  showCloseButton = true,
  children,
  footer,
  className,
  panelClassName,
  ariaLabel,
}: GlassModalProps) {
  const { language } = useLanguage();
  const shouldReduce = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();

  // Body scroll lock + restore previously focused element on close.
  useEffect(() => {
    if (!open) return;

    previouslyFocused.current =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement) : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = prevOverflow;
      previouslyFocused.current?.focus?.();
    };
  }, [open]);

  // Focus first focusable element when the panel mounts.
  useEffect(() => {
    if (!open) return;
    // Defer one frame so the node is in the DOM.
    const raf = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      // Un `autoFocus` del contenido manda sobre el primer control.
      if (panel.contains(document.activeElement)) return;
      const first = focusableElements(panel)[0] ?? panel;
      first.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }

      if (event.key !== 'Tab') return;

      if (panelRef.current) trapTabKey(event, panelRef.current);
    },
    [onClose],
  );

  const handleBackdropClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (!dismissOnBackdrop) return;
      if (event.target === event.currentTarget) {
        onClose();
      }
    },
    [dismissOnBackdrop, onClose],
  );

  const labelledBy = title ? titleId : undefined;
  const describedBy = description ? descId : undefined;

  // Sólo opacidad: el movimiento explica que algo se superpuso, nada más.
  const fade = {
    initial: { opacity: shouldReduce ? 1 : 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
    transition: { duration: shouldReduce ? 0 : 0.15 },
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="glass-modal-backdrop"
          className={cn(
            'fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6',
            'bg-black/50',
            className,
          )}
          onMouseDown={handleBackdropClick}
          onKeyDown={handleKeyDown}
          role="presentation"
          {...fade}
        >
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={!labelledBy ? ariaLabel : undefined}
            aria-labelledby={labelledBy}
            aria-describedby={describedBy}
            tabIndex={-1}
            className={cn(
              'relative w-full outline-none',
              'rounded-lg border border-n-200 bg-n-0 text-n-1000 shadow-e3',
              SIZE_CLASSES[size],
              'max-h-[90vh] flex flex-col',
              panelClassName,
            )}
          >
            {(title || showCloseButton) && (
              <div className="shrink-0 flex items-start justify-between gap-4 px-6 pt-6 pb-4">
                <div className="flex-1 min-w-0">
                  {title && (
                    <h2
                      id={titleId}
                      className="font-heading text-xl leading-snug text-n-1000"
                    >
                      {title}
                    </h2>
                  )}
                  {description && (
                    <p
                      id={descId}
                      className="mt-1.5 text-sm text-n-700 leading-body"
                    >
                      {description}
                    </p>
                  )}
                </div>
                {showCloseButton && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label={language === 'es' ? 'Cerrar' : 'Close'}
                    className="-mr-2 -mt-1.5 inline-flex size-10 shrink-0 items-center justify-center rounded-md text-n-700 transition-colors duration-150 hover:bg-n-100 hover:text-n-1000 focus-visible:outline-2 focus-visible:outline-gold-500"
                  >
                    <XIcon size={18} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            <div
              className={cn(
                'flex-1 min-h-0 overflow-y-auto',
                'px-6',
                title || showCloseButton ? 'pb-4' : 'py-6',
              )}
              // Let nested wheel events reach this container instead of being
              // consumed by Lenis smooth scroll at the document level.
              data-lenis-prevent=""
            >
              {children}
            </div>

            {footer && (
              <div
                className={cn(
                  'shrink-0 px-6 py-4 border-t border-n-200',
                  'flex items-center justify-end gap-2',
                )}
              >
                {footer}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
