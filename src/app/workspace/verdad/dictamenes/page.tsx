'use client';

/** Dictámenes: el dictamen parte de un informe NIIF emitido; aquí se abre la consulta. */
import { ReportStart } from '@/components/workspace/areas/shared/ReportStart';
import { useLanguage } from '@/context/LanguageContext';

export default function DictamenesPage() {
  const { t } = useLanguage();
  const { title, description, ...start } = t.elite.areas.verdad.submodules.dictamenes;
  return (
    <ReportStart
      area="verdad"
      title={title}
      description={description}
      start={{ caseType: 'fiscal_audit_opinion', ...start }}
    />
  );
}
