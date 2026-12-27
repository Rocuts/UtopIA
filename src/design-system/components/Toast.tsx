'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  CheckCircleIcon,
  InfoIcon,
  WarningCircleIcon,
  WarningIcon,
  XIcon,
  type Icon,
} from '@/components/ui/icons';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';

type ToastVariant = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
  duration?: number;
}

interface ToastContextValue {
  toast: (variant: ToastVariant, message: string, duration?: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

const VARIANT: Record<ToastVariant, { icon: Icon; ink: string }> = {
  success: { icon: CheckCircleIcon, ink: 'text-success' },
  error: { icon: WarningCircleIcon, ink: 'text-danger' },
  warning: { icon: WarningIcon, ink: 'text-warning' },
  info: { icon: InfoIcon, ink: 'text-n-700' },
};

function ToastNotification({ item, onDismiss }: { item: ToastItem; onDismiss: (id: string) => void }) {
  const { language } = useLanguage();
  const { icon: StateIcon, ink } = VARIANT[item.variant];

  useEffect(() => {
    const timer = setTimeout(() => onDismiss(item.id), item.duration ?? 4000);
    return () => clearTimeout(timer);
  }, [item, onDismiss]);

  return (
    <div className="pointer-events-auto flex w-full items-start gap-3 rounded-md border border-n-900 bg-n-0 py-2 pl-4 pr-2 shadow-md sm:w-96">
      <StateIcon size={18} weight="fill" className={cn('mt-[7px] shrink-0', ink)} aria-hidden="true" />
      <p className="min-w-0 flex-1 break-words py-1.5 text-sm text-n-1000">{item.message}</p>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label={language === 'es' ? 'Cerrar aviso' : 'Close notice'}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-n-700 transition-colors hover:bg-n-100 hover:text-n-1000 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 max-md:h-10 max-md:w-10"
      >
        <XIcon size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback((variant: ToastVariant, message: string, duration?: number) => {
    setToasts((prev) => [...prev, { id: crypto.randomUUID(), variant, message, duration }]);
  }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-[200] flex flex-col items-end gap-2 sm:left-auto"
      >
        {toasts.map((t) => (
          <ToastNotification key={t.id} item={t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
