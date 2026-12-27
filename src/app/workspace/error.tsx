'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/Button';
import { StatusScreen } from '@/components/workspace/status/StatusScreen';
import { STATUS_MESSAGES } from '@/components/workspace/status/messages';
import { useLanguage } from '@/context/LanguageContext';

/** Límite de error del contenido: el shell (cabecera, chat) sigue montado. */
export default function WorkspaceError({ error, retry }: { error: unknown; retry: () => void }) {
  const { language } = useLanguage();
  const t = STATUS_MESSAGES[language];
  const digest =
    error && typeof error === 'object' && 'digest' in error && typeof error.digest === 'string'
      ? error.digest
      : null;

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusScreen
      role="alert"
      title={t.errorTitle}
      body={t.errorBody}
      homeLabel={t.home}
      action={<Button onClick={() => retry()}>{t.retry}</Button>}
      // Sólo el identificador: el mensaje puede traer detalles internos.
      detail={
        digest && (
          <p className="text-xs text-n-600">
            {t.reference} <code className="font-code">{digest}</code>
          </p>
        )
      }
    />
  );
}
