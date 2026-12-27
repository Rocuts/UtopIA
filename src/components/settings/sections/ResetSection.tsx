'use client';

/**
 * Ajustes › Restablecer. Borra claves de este navegador y recarga para que cada
 * proveedor lea sus valores iniciales. No toca nada en el servidor.
 */

import { useState } from 'react';
import { DENSITY_STORAGE_KEY } from '@/components/providers/DensityProvider';
import { THEME_STORAGE_KEY } from '@/components/providers/ThemeProvider';
import { Button } from '@/components/ui/Button';
import { ERP_CONNECTIONS_KEY } from '@/components/workspace/erp-connections';
import { Notice } from '@/components/workspace/accounting/ui';
import { useLanguage } from '@/context/LanguageContext';
import { Section } from '../Section';

const UI_KEYS = [THEME_STORAGE_KEY, DENSITY_STORAGE_KEY, 'language'];
const SCOPES = {
  ui: UI_KEYS,
  all: [...UI_KEYS, ERP_CONNECTIONS_KEY, 'utopia_conversations', 'utopia_conversation_docs'],
} as const;

export function ResetSection() {
  const { t } = useLanguage();
  const s = t.workspace.settings;
  const [confirming, setConfirming] = useState<keyof typeof SCOPES | null>(null);
  const [failed, setFailed] = useState(false);

  function reset(scope: keyof typeof SCOPES) {
    try {
      for (const key of SCOPES[scope]) window.localStorage.removeItem(key);
    } catch {
      setFailed(true);
      return;
    }
    window.location.reload();
  }

  const rows = [
    { scope: 'ui', title: s.resetUi, desc: s.resetUiDesc },
    { scope: 'all', title: s.resetAll, desc: s.resetAllDesc },
  ] as const;

  return (
    <Section title={s.navReset} desc={s.resetDesc}>
      <ul className="max-w-2xl border-t border-n-200 text-sm">
        {rows.map((r) => (
          <li key={r.scope} className="border-b border-n-200 py-4">
            <p className="font-semibold text-n-1000">{r.title}</p>
            <p className="mt-0.5 text-n-700">{r.desc}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {confirming === r.scope ? (
                <>
                  <Button variant="danger" onClick={() => reset(r.scope)}>{s.resetConfirm}</Button>
                  <Button variant="secondary" onClick={() => setConfirming(null)}>{s.cancel}</Button>
                </>
              ) : (
                <Button variant="secondary" aria-label={`${s.resetAction}: ${r.title}`} onClick={() => setConfirming(r.scope)}>
                  {s.resetAction}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {failed && (
        <div className="mt-4 max-w-2xl">
          <Notice alert>{s.resetError}</Notice>
        </div>
      )}
    </Section>
  );
}
