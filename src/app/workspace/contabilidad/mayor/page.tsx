'use client';

import { useLanguage } from '@/context/LanguageContext';
import { LedgerView } from '@/components/workspace/accounting/LedgerView';
import { Page } from '@/components/workspace/accounting/ui';

export default function MayorPage() {
  const { t } = useLanguage();
  return (
    <Page title={t.accounting.ledger} subtitle={t.accounting.ledgerDesc}>
      <LedgerView />
    </Page>
  );
}
