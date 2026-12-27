'use client';

/**
 * Ajustes: lista de secciones a la izquierda y su formulario a la derecha. La
 * sección va en el ancla (`#conexiones`), así se puede enlazar.
 */

import { useSyncExternalStore } from 'react';
import { AppearanceSection } from '@/components/settings/sections/AppearanceSection';
import { PlanSection } from '@/components/settings/sections/PlanSection';
import { PrivacySection, usePrivacyNavLabel } from '@/components/settings/sections/PrivacySection';
import { ResetSection } from '@/components/settings/sections/ResetSection';
import { SecuritySection } from '@/components/settings/sections/SecuritySection';
import { Section } from '@/components/settings/Section';
import { Page } from '@/components/workspace/accounting/ui';
import { ERPConnector } from '@/components/workspace/ERPConnector';
import { useLanguage } from '@/context/LanguageContext';
import { useModoSinBase } from '@/context/ModoSinBaseContext';
import { cn } from '@/lib/utils';

const SECTIONS = ['apariencia', 'conexiones', 'plan', 'seguridad', 'privacidad', 'restablecer'] as const;
type SectionId = (typeof SECTIONS)[number];

/** Conexiones, plan, cuenta y solicitudes de datos viven en la base. */
const SIN_BASE: readonly SectionId[] = ['apariencia', 'restablecer'];

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function currentSection(): SectionId {
  const hash = window.location.hash.slice(1);
  const found = SECTIONS.find((id) => id === hash);
  if (found) return found;
  // Stripe devuelve aquí con `?billing=success`.
  return new URLSearchParams(window.location.search).has('billing') ? 'plan' : 'apariencia';
}

export default function SettingsPage() {
  const { t } = useLanguage();
  const s = t.workspace.settings;
  const sections = useModoSinBase() ? SIN_BASE : SECTIONS;
  const requested = useSyncExternalStore(subscribe, currentSection, () => 'apariencia' as const);
  const active = sections.includes(requested) ? requested : 'apariencia';
  const labels: Record<SectionId, string> = {
    apariencia: s.navAppearance,
    conexiones: s.navConnections,
    plan: s.navPlan,
    seguridad: s.navSecurity,
    privacidad: usePrivacyNavLabel(),
    restablecer: s.navReset,
  };

  return (
    <Page title={s.title}>
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12">
        <nav aria-label={s.sections} className="lg:sticky lg:top-8">
          <ul className="grid grid-cols-2 gap-x-2 border-y border-n-200 py-2 sm:grid-cols-3 lg:grid-cols-1 lg:border-y-0 lg:py-0">
            {sections.map((id) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  aria-current={active === id ? 'true' : undefined}
                  className={cn(
                    'flex min-h-10 items-center rounded-md px-3 text-sm text-n-1000 transition-colors duration-150',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500',
                    active === id ? 'bg-selected font-semibold' : 'hover:bg-n-100',
                  )}
                >
                  {labels[id]}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0">
          {active === 'apariencia' && <AppearanceSection />}
          {active === 'conexiones' && (
            <Section title={s.navConnections} desc={s.connectionsDesc}>
              <ERPConnector />
            </Section>
          )}
          {active === 'plan' && <PlanSection />}
          {active === 'seguridad' && <SecuritySection />}
          {active === 'privacidad' && <PrivacySection />}
          {active === 'restablecer' && <ResetSection />}
        </div>
      </div>
    </Page>
  );
}
