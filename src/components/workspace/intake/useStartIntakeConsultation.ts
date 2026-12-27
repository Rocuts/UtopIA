'use client';

import { useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useLanguage } from '@/context/LanguageContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import type { StoredDocument } from '@/lib/storage/conversation-history';
import { buildIntakeMessage, type ChatIntake } from './intakeMessage';

/**
 * Cierre común de los asistentes que terminan en el chat: abre la consulta con
 * los datos del formulario y el documento leído, y lleva a la persona a ella.
 */
export function useStartIntakeConsultation() {
  const { startConsultationFromIntake, setActiveMode, clearIntakeDraft, setIntakeModalOpen } =
    useWorkspace();
  const { language } = useLanguage();
  const router = useRouter();
  const pathname = usePathname();

  return useCallback(
    (useCase: string, intake: ChatIntake, document: StoredDocument | null) => {
      startConsultationFromIntake(useCase, {
        message: buildIntakeMessage(intake, language),
        documents: document ? [document] : [],
      });
      setActiveMode('chat');
      clearIntakeDraft(intake.caseType);
      setIntakeModalOpen(false);
      // El chat sólo se muestra en /workspace, y los asistentes se abren desde
      // cualquier área (por ejemplo /workspace/intake).
      if (pathname !== '/workspace') router.push('/workspace');
    },
    [
      startConsultationFromIntake,
      setActiveMode,
      clearIntakeDraft,
      setIntakeModalOpen,
      language,
      router,
      pathname,
    ],
  );
}
