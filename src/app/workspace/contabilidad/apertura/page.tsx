'use client';

import { useLanguage } from '@/context/LanguageContext';
import { OpeningBalanceUploader } from '@/components/workspace/accounting/OpeningBalanceUploader';
import { Page } from '@/components/workspace/accounting/ui';

export default function AperturaPage() {
  const { t } = useLanguage();
  return (
    <Page title={t.accounting.openingBalance} subtitle={t.accounting.openingBalanceDesc}>
      <OpeningBalanceUploader />
    </Page>
  );
}
