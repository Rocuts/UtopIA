'use client';

/** Análisis financiero: abre la consulta `financial_intel` con los datos del usuario. */
import { ReportStart } from '@/components/workspace/areas/shared/ReportStart';
import { useLanguage } from '@/context/LanguageContext';

export default function InteligenciaFinancieraPage() {
  const { t } = useLanguage();
  const { title, description, ...start } = t.elite.areas.valor.submodules.inteligenciaFinanciera;
  return (
    <ReportStart
      area="valor"
      title={title}
      description={description}
      start={{ caseType: 'financial_intel', ...start }}
    />
  );
}
