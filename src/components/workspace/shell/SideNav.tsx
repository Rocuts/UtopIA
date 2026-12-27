'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/context/LanguageContext';
import { useModoSinBase } from '@/context/ModoSinBaseContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useIsMac } from '@/hooks/useIsMac';
import { NiifEliteButton } from '@/components/workspace/NiifEliteButton';
import { cn } from '@/lib/utils';
import { navVisible, resolveNav } from './nav-map';

interface SideNavProps {
  /** En pantallas angostas el menú es un panel; en escritorio siempre está. */
  open: boolean;
  onClose: () => void;
  onSearch: () => void;
  onAsk: () => void;
}

const FOCUS = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gold-500';

export function SideNav({ open, onClose, onSearch, onAsk }: SideNavProps) {
  const pathname = usePathname() ?? '';
  const { language } = useLanguage();
  const { setActiveCase, setActiveCaseType, setActiveMode } = useWorkspace();
  const isMac = useIsMac();
  const nav = navVisible(useModoSinBase());
  const es = language === 'es';
  const { section, link } = resolveNav(pathname);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // «Inicio» siempre lleva al inicio, aunque haya un caso abierto. Una corrida
  // en curso no se corta: la página la mantiene montada.
  const goHome = () => {
    setActiveCase(null);
    setActiveCaseType(null);
    setActiveMode('chat');
  };

  return (
    <>
      {open && (
        <div aria-hidden="true" onClick={onClose} className="fixed inset-0 top-13 z-40 bg-black/50 lg:hidden" />
      )}
      <div
        id="menu-principal"
        className={cn(
          'z-40 h-full w-60 shrink-0 flex-col bg-n-100 py-3',
          open ? 'fixed top-13 bottom-0 left-0 flex h-auto' : 'hidden',
          'lg:static lg:flex lg:h-full',
        )}
      >
        <div className="px-3 pb-3">
          <NiifEliteButton className="w-full" />
          <button
            type="button"
            onClick={onSearch}
            aria-haspopup="dialog"
            className={cn(
              'mt-2 flex h-9 w-full items-center justify-between rounded-md border border-n-300 bg-n-0 px-3 text-sm text-n-700 hover:text-n-1000',
              FOCUS,
            )}
          >
            <span>{es ? 'Buscar' : 'Search'}</span>
            <kbd suppressHydrationWarning className="font-sans text-xs text-n-600">
              {isMac ? '⌘ K' : 'Ctrl K'}
            </kbd>
          </button>
        </div>

        <nav
          aria-label={es ? 'Principal' : 'Main'}
          className="styled-scrollbar min-h-0 flex-1 overflow-y-auto"
        >
          <ul>
            {nav.map((s) => {
              const inside = s === section;
              const current = inside && !link;
              return (
                <li key={s.href}>
                  <Link
                    href={s.href}
                    prefetch={false}
                    aria-current={current ? 'page' : undefined}
                    onClick={() => {
                      if (s.href === '/workspace') goHome();
                      onClose();
                    }}
                    className={cn(
                      'flex min-h-9 items-center px-5 text-sm',
                      inside ? 'font-semibold text-n-1000' : 'text-n-700 hover:text-n-1000',
                      current && 'bg-n-200',
                      FOCUS,
                    )}
                  >
                    {es ? s.es : s.en}
                  </Link>
                  {inside && s.children && (
                    <ul className="pb-1.5">
                      {s.children.map((c) => {
                        const on = c === link;
                        return (
                          <li key={c.href}>
                            <Link
                              href={c.href}
                              prefetch={false}
                              aria-current={on ? 'page' : undefined}
                              onClick={onClose}
                              className={cn(
                                'flex min-h-8 items-center pl-8 pr-4 text-sm',
                                on ? 'bg-n-200 font-semibold text-n-1000' : 'text-n-700 hover:text-n-1000',
                                FOCUS,
                              )}
                            >
                              {es ? c.es : c.en}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="px-3 pt-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onAsk();
            }}
            className={cn(
              'h-11 w-full rounded-md border border-n-300 bg-n-0 px-3 text-left text-sm font-semibold text-n-1000 hover:border-n-600',
              FOCUS,
            )}
          >
            {es ? 'Preguntar al asistente' : 'Ask the assistant'}
          </button>
        </div>
      </div>
    </>
  );
}
