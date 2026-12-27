'use client';

/**
 * Barra inferior de «Mi negocio», sólo donde el menú lateral está oculto
 * (menos de 1024px): ahorra abrir el menú para lo que se usa a diario. En
 * escritorio repetiría el menú, así que no se muestra.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/workspace/pyme', es: 'Resumen', en: 'Summary' },
  { href: '/workspace/pyme/libro', es: 'Ventas y gastos', en: 'Sales and expenses' },
  { href: '/workspace/pyme/fechas', es: 'Fechas de pago', en: 'Due dates' },
  { href: '/workspace/pyme/pagos', es: 'Lo que debo', en: 'What I owe' },
] as const;

export function PymeBottomNav() {
  const pathname = usePathname() ?? '';
  const { language } = useLanguage();

  return (
    <nav
      aria-label={language === 'es' ? 'Mi negocio' : 'My business'}
      className="sticky bottom-0 z-30 grid w-full grid-cols-4 border-t border-n-300 bg-n-0 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {TABS.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex min-h-14 items-center justify-center px-1 text-center text-xs leading-tight',
              'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gold-500',
              active ? 'bg-selected font-semibold text-n-1000' : 'text-n-700',
            )}
          >
            {tab[language]}
          </Link>
        );
      })}
    </nav>
  );
}
