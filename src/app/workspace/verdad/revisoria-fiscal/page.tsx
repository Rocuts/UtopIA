'use client';

/** Revisoría fiscal: comprueba si la empresa debe tener revisor fiscal. */
import { SectionHeader } from '@/components/ui/SectionHeader';
import { AreaShell } from '@/components/workspace/layouts/AreaShell';
import { StatutoryAuditorCheck } from '@/components/workspace/verdad/StatutoryAuditorCheck';
import { useLanguage } from '@/context/LanguageContext';

export default function RevisoriaFiscalPage() {
  const { t } = useLanguage();
  const { title, description } = t.elite.areas.verdad.submodules.revisoriaFiscal;
  return (
    <AreaShell areaAccent="verdad">
      <SectionHeader titleAs="h1" title={title} subtitle={description} />
      <StatutoryAuditorCheck />
    </AreaShell>
  );
}
