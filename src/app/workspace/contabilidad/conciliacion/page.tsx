'use client';

import { useLanguage } from '@/context/LanguageContext';
import { ReconciliationView } from '@/components/workspace/contabilidad/ReconciliationView';
import { Page } from '@/components/workspace/accounting/ui';

export default function ConciliacionPage() {
  const { t } = useLanguage();
  return (
    <Page title={t.accounting.bankReconciliation} subtitle={t.accounting.bankReconciliationDesc}>
      <ReconciliationView />
    </Page>
  );
}
