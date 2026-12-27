'use client';

import { StatusScreen } from '@/components/workspace/status/StatusScreen';
import { STATUS_MESSAGES } from '@/components/workspace/status/messages';
import { useLanguage } from '@/context/LanguageContext';

export default function WorkspaceNotFound() {
  const { language } = useLanguage();
  const t = STATUS_MESSAGES[language];
  return <StatusScreen title={t.notFoundTitle} body={t.notFoundBody} homeLabel={t.home} />;
}
