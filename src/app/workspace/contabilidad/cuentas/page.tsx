'use client';

import { useLanguage } from '@/context/LanguageContext';
import { ChartOfAccountsTree } from '@/components/workspace/accounting/ChartOfAccountsTree';
import { Page } from '@/components/workspace/accounting/ui';

export default function CuentasPage() {
  const { t } = useLanguage();
  return (
    <Page title={t.accounting.chartOfAccounts} subtitle={t.accounting.chartOfAccountsDesc}>
      <ChartOfAccountsTree />
    </Page>
  );
}
