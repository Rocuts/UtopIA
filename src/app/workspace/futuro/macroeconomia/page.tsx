'use client';

/**
 * Economía: TRM, inflación y tasa del Banco de la República con fuente y
 * vigencia, desde /api/macro/current. Lo que no se pudo verificar es N/D con su
 * motivo; no hay proyecciones ni recomendaciones (auditoría valoracion-02).
 */
import { useEffect, useState } from 'react';
import { SectionHeader } from '@/components/ui/SectionHeader';
import {
  MacroIndicatorsView,
  type MacroViewState,
} from '@/components/workspace/areas/shared/MacroIndicatorsView';
import { AreaShell } from '@/components/workspace/layouts/AreaShell';
import { useLanguage } from '@/context/LanguageContext';
import type { MacroFactors } from '@/lib/pillars/types';

export default function MacroeconomiaPage() {
  const { t, language } = useLanguage();
  const ds = t.elite.dataStatus;
  const [state, setState] = useState<MacroViewState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/macro/current')
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as MacroFactors;
        if (!cancelled) setState({ status: 'ready', data });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AreaShell areaAccent="futuro">
      <SectionHeader titleAs="h1" title={ds.macro.title} subtitle={ds.macro.lede} />
      <div className="mt-8">
        <MacroIndicatorsView state={state} language={language} t={ds} />
      </div>
      <p className="mt-6 max-w-3xl text-sm leading-normal text-n-700">{ds.macro.noProjections}</p>
    </AreaShell>
  );
}
