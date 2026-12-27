'use client';

/** Valor de la empresa: abre el informe `business_valuation` con el documento del usuario. */
import { ReportStart } from '@/components/workspace/areas/shared/ReportStart';
import { useLanguage } from '@/context/LanguageContext';

export default function ValoracionPage() {
  const { t } = useLanguage();
  const { title, description, ...start } = t.elite.areas.valor.submodules.valoracion;
  return (
    <ReportStart
      area="valor"
      title={title}
      description={description}
      start={{ caseType: 'business_valuation', ...start }}
    />
  );
}
