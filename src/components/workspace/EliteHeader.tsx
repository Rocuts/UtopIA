'use client';

/**
 * Franja superior: marca, ecuación patrimonial del último informe, avisos y
 * cuenta. Es oscura en los dos temas porque es el sello del producto.
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CaretDownIcon, ListIcon, XIcon } from '@/components/ui/icons';
import { InsightInboxButton } from '@/components/notifications/InsightInboxButton';
import { useTheme, type Theme } from '@/components/providers/ThemeProvider';
import { useLanguage } from '@/context/LanguageContext';
import { useModoSinBase } from '@/context/ModoSinBaseContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useMenuKeys } from '@/hooks/useMenuKeys';
import { authClient } from '@/lib/auth/client';
import { cn } from '@/lib/utils';
import { EquationBar } from './shell/EquationBar';

const BAR_FOCUS = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-bar-gold';

// ─── Idioma y tema, dentro del menú de la cuenta ─────────────────────────────

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="px-3 py-2">
      <p aria-hidden="true" className="mb-1.5 text-xs text-n-600">{label}</p>
      <div className="flex rounded-md border border-n-300">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="menuitemradio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={cn(
              'h-8 flex-1 px-2.5 text-xs font-medium transition-colors first:rounded-l-xs last:rounded-r-xs',
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-500',
              value === o.value ? 'bg-n-900 text-n-0' : 'text-n-700 hover:bg-n-100 hover:text-n-1000',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Preferences() {
  const { language, setLanguage } = useLanguage();
  const { theme, setTheme } = useTheme();
  const es = language === 'es';
  return (
    <>
      <Choice
        label={es ? 'Idioma' : 'Language'}
        value={language}
        options={[{ value: 'es', label: 'Español' }, { value: 'en', label: 'English' }] as const}
        onChange={setLanguage}
      />
      <Choice<Theme>
        label={es ? 'Tema' : 'Theme'}
        value={theme}
        options={[
          { value: 'light', label: es ? 'Claro' : 'Light' },
          { value: 'dark', label: es ? 'Oscuro' : 'Dark' },
          { value: 'system', label: es ? 'Sistema' : 'System' },
        ]}
        onChange={setTheme}
      />
    </>
  );
}

// ─── User Menu ───────────────────────────────────────────────────────────────

function UserMenu() {
  const { language } = useLanguage();
  const { lastCompletedReport, setActiveCaseType, setActiveMode } = useWorkspace();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useMenuKeys(rootRef, open, () => setOpen(false));
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      const el = rootRef.current;
      if (!el) return;
      if (!el.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  // Sesión real BetterAuth. En fase 1 (auth no activada) no hay sesión y el
  // menú ofrece "Iniciar sesión" en vez de un logout muerto.
  const { data: session } = authClient.useSession();
  const sessionUser = session?.user ?? null;
  const sinBase = useModoSinBase();

  const initials = sessionUser?.name
    ? sessionUser.name
        .split(/\s+/)
        .map((p) => p[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'YO';

  const handleSignOut = async () => {
    setOpen(false);
    await authClient.signOut();
    router.push('/login');
  };

  const leave = async () => {
    await fetch('/api/acceso', { method: 'DELETE' }).catch(() => null);
    window.location.assign('/acceso');
  };

  const labels = {
    settings: language === 'es' ? 'Configuración' : 'Settings',
    signOut: language === 'es' ? 'Cerrar sesión' : 'Sign out',
    signIn: language === 'es' ? 'Iniciar sesión' : 'Sign in',
    anonymous: language === 'es' ? 'Sesión anónima' : 'Anonymous session',
    trial:
      language === 'es'
        ? 'Versión de pruebas. Todo se guarda sólo en este navegador.'
        : 'Trial version. Everything is saved only in this browser.',
    leave: language === 'es' ? 'Salir' : 'Leave',
    menu: language === 'es' ? 'Menú de usuario' : 'User menu',
    lastReport: language === 'es' ? 'Último informe' : 'Latest report',
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          'flex items-center gap-1.5 rounded-md pl-1 pr-2 py-1',
          'transition-colors hover:bg-white/10',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-bar-gold',
        )}
      >
        <span
          className={cn(
            'inline-flex h-7 w-7 items-center justify-center rounded-md',
            'bg-bar-gold text-xs font-bold text-black',
          )}
        >
          {initials}
        </span>
        <span className="sr-only">{labels.menu}</span>
        <CaretDownIcon
          aria-hidden="true"
          className={cn(
            'h-3 w-3 text-bar-muted',
            open && 'rotate-180',
          )}
        />
      </button>

        {open && (
          <div
            role="menu"
            aria-label={labels.menu}
            className={cn(
              'absolute right-0 top-full z-[60] mt-2 min-w-60 rounded-xl border border-n-300 bg-n-0 py-1.5 shadow-e4',
            )}
          >
            {lastCompletedReport && (
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  setOpen(false);
                  setActiveCaseType('niif_report');
                  setActiveMode('pipeline');
                  router.push('/workspace');
                }}
                className={cn(
                  'w-full flex items-center gap-2 px-3 py-2 text-left text-sm',
                  'text-n-800 hover:bg-n-100 transition-colors',
                )}
              >
                <span className="flex-1 min-w-0">
                  <span className="block font-medium truncate">{labels.lastReport}</span>
                  <span className="block text-xs text-n-700 truncate">
                    {lastCompletedReport.company.name}
                  </span>
                </span>
              </button>
            )}
            <Preferences />
            <Link
              href="/workspace/settings"
              prefetch={false}
              role="menuitem"
              onClick={() => setOpen(false)}
              className={cn(
                'flex items-center gap-2 px-3 py-2 text-sm',
                'text-n-800 hover:bg-n-100 transition-colors',
              )}
            >
              <span>{labels.settings}</span>
            </Link>
            <div
              className="my-1 mx-2 h-px bg-n-200"
              aria-hidden="true"
            />
            {sinBase ? (
              <>
                <p className="max-w-60 px-3 py-2 text-xs leading-normal text-n-700">{labels.trial}</p>
                <button
                  role="menuitem"
                  type="button"
                  onClick={leave}
                  className="flex w-full items-center px-3 py-2 text-left text-sm text-n-800 transition-colors hover:bg-n-100"
                >
                  {labels.leave}
                </button>
              </>
            ) : sessionUser ? (
              <>
                <div className="px-3 py-2 text-xs text-n-600 truncate" aria-hidden="true">
                  {sessionUser.email}
                </div>
                <button
                  role="menuitem"
                  type="button"
                  onClick={handleSignOut}
                  className={cn(
                    'w-full flex items-center gap-2 px-3 py-2 text-xs text-left',
                    'text-n-800 hover:bg-n-100 transition-colors',
                  )}
                >
                  <span>{labels.signOut}</span>
                </button>
              </>
            ) : (
              <>
                <div className="px-3 py-2 text-xs text-n-600" aria-hidden="true">
                  {labels.anonymous}
                </div>
                <Link
                  href="/login"
                  prefetch={false}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className={cn(
                    'flex items-center gap-2 px-3 py-2 text-sm',
                    'text-n-800 hover:bg-n-100 transition-colors',
                  )}
                >
                  <span>{labels.signIn}</span>
                </Link>
              </>
            )}
          </div>
        )}
    </div>
  );
}

// ─── Franja ──────────────────────────────────────────────────────────────────

export interface EliteHeaderProps {
  menuOpen: boolean;
  onToggleMenu: () => void;
}

export function EliteHeader({ menuOpen, onToggleMenu }: EliteHeaderProps) {
  const { language } = useLanguage();
  const sinBase = useModoSinBase();
  const es = language === 'es';

  return (
    <header
      role="banner"
      className="relative z-50 flex h-13 shrink-0 items-center gap-4 bg-bar px-3 text-bar-fg md:px-5"
    >
      <button
        type="button"
        onClick={onToggleMenu}
        aria-expanded={menuOpen}
        aria-controls="menu-principal"
        aria-label={menuOpen ? (es ? 'Cerrar menú' : 'Close menu') : es ? 'Abrir menú' : 'Open menu'}
        className={cn('inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-white/10 lg:hidden', BAR_FOCUS)}
      >
        {menuOpen ? <XIcon className="h-5 w-5" aria-hidden="true" /> : <ListIcon className="h-5 w-5" aria-hidden="true" />}
      </button>

      <Link
        href="/workspace"
        prefetch={false}
        className={cn('font-heading shrink-0 rounded-sm text-2xl leading-none tracking-normal lg:w-52', BAR_FOCUS)}
      >
        1<span className="text-bar-gold">+</span>1
      </Link>

      <EquationBar />

      <div className="ml-auto flex shrink-0 items-center gap-1">
        {!sinBase && (
          <InsightInboxButton className="text-bar-muted hover:bg-white/10 hover:text-bar-fg focus-visible:ring-bar-gold" />
        )}
        <UserMenu />
      </div>
    </header>
  );
}

export default EliteHeader;
