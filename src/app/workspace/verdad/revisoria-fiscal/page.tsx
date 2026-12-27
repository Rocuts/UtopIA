'use client';

/** Revisoría fiscal: sin proceso propio todavía; la página lo dice y no muestra cifras. */
import { TextLink } from '@/components/workspace/areas/shared/links';
import { ReportStart } from '@/components/workspace/areas/shared/ReportStart';
import { useLanguage } from '@/context/LanguageContext';

export default function RevisoriaFiscalPage() {
  const { t, language } = useLanguage();
  const { revisoriaFiscal, dictamenes } = t.elite.areas.verdad.submodules;
  return (
    <ReportStart area="verdad" title={revisoriaFiscal.title} description={revisoriaFiscal.description}>
      {language === 'es' ? 'Para el dictamen del revisor fiscal, vaya a ' : 'For the statutory auditor’s opinion, go to '}
      <TextLink href="/workspace/verdad/dictamenes">{dictamenes.title}</TextLink>.
    </ReportStart>
  );
}
