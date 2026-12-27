'use client';

/** Debida diligencia: abre la consulta `due_diligence` con los datos del usuario. */
import { ReportStart } from '@/components/workspace/areas/shared/ReportStart';
import { useLanguage } from '@/context/LanguageContext';

export default function DueDiligencePage() {
  const { t } = useLanguage();
  const { title, description, ...start } = t.elite.areas.valor.submodules.dueDiligence;
  return (
    <ReportStart
      area="valor"
      title={title}
      description={description}
      start={{ caseType: 'due_diligence', ...start }}
    />
  );
}
