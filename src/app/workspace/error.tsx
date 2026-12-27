'use client';

import { useEffect } from 'react';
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
      action={
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex h-10 items-center rounded-lg bg-gold-500 px-4 text-sm font-semibold text-black transition-colors hover:bg-gold-600"
        >
          {t.retry}
        </button>
      }
      // Sólo el identificador: el mensaje puede traer detalles internos.
      detail={
        digest && (
          <p className="text-xs text-n-600">
            {t.reference} <code className="font-mono">{digest}</code>
          </p>
        )
      }
    />
  );
}
