'use client';

import { SectionHeader } from '@/components/ui/SectionHeader';
import { FiscalAgentPanel } from '@/components/workspace/escudo/FiscalAgentPanel';
import { AreaShell } from '@/components/workspace/layouts/AreaShell';
import { useLanguage } from '@/context/LanguageContext';

export default function AnalisisFiscalPage() {
  const { t } = useLanguage();
  const { title, description } = t.elite.areas.escudo.submodules.agenteFiscal;
  return (
    <AreaShell areaAccent="escudo">
      <SectionHeader titleAs="h1" title={title} subtitle={description} />
      <FiscalAgentPanel />
    </AreaShell>
  );
}
