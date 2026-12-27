'use client';

/** Conciliación fiscal: abre el informe `tax_reconciliation` con el documento del usuario. */
import { ReportStart } from '@/components/workspace/areas/shared/ReportStart';
import { useLanguage } from '@/context/LanguageContext';

export default function ConciliacionFiscalPage() {
  const { t } = useLanguage();
  const { title, description, ...start } = t.elite.areas.verdad.submodules.conciliacionFiscal;
  return (
    <ReportStart
      area="verdad"
      title={title}
      description={description}
      start={{ caseType: 'tax_reconciliation', ...start }}
    />
  );
}
