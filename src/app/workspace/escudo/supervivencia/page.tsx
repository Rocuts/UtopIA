'use client';

import { SectionHeader } from '@/components/ui/SectionHeader';
import { SurvivalModePanel } from '@/components/workspace/areas/SurvivalModePanel';
import { AreaShell } from '@/components/workspace/layouts/AreaShell';
import { useLanguage } from '@/context/LanguageContext';

export default function CajaContingenciasPage() {
  const { t } = useLanguage();
  const { title, description } = t.elite.areas.escudo.submodules.supervivencia;
  return (
    <AreaShell areaAccent="escudo">
      <SectionHeader titleAs="h1" title={title} subtitle={description} />
      <SurvivalModePanel />
    </AreaShell>
  );
}
