'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  IntakePipelineError,
  runIntakePipeline,
  type IntakePipeline,
} from '@/components/workspace/intake/intakePipeline';
import {
  loadConversation,
  loadConversationDocs,
  saveConversation,
  saveConversationDocs,
  type StoredDocument,
} from '@/lib/storage/conversation-history';

/** Informe terminado: mensaje de la conversación y documento para las preguntas siguientes. */
export interface IntakeReport {
  messageId: string;
  content: string;
  document: StoredDocument;
}

export type IntakeReportRun =
  | { status: 'running'; progress: string | null }
  | { status: 'done'; report: IntakeReport }
  /** `detail`: motivo que da el servidor, listo para mostrar. */
  | { status: 'error'; error: unknown; detail: string | null; stopped: boolean };

/** Prefijo de los mensajes que son un informe: no se regeneran con el chat. */
export const REPORT_MESSAGE_PREFIX = 'report-';

function persistReport(conversationId: string, report: IntakeReport): void {
  const conversation = loadConversation(conversationId);
  if (conversation) {
    saveConversation({
      ...conversation,
      messages: [
        ...conversation.messages,
        { id: report.messageId, role: 'assistant', content: report.content },
      ],
    });
  }
  saveConversationDocs(conversationId, [...loadConversationDocs(conversationId), report.document]);
}

/**
 * Informes especializados en curso, por conversación.
 *
 * Viven en el proveedor del workspace y no en el chat: cambiar de área desmonta
 * el chat, y abortar ahí tiraría minutos de proceso ya pagado.
 */
export function useIntakeReports(onSettled: () => void) {
  const [runs, setRuns] = useState<Record<string, IntakeReportRun>>({});
  const jobsRef = useRef(new Map<string, { pipeline: IntakePipeline; controller: AbortController }>());

  useEffect(() => {
    const jobs = jobsRef.current;
    return () => {
      for (const job of jobs.values()) job.controller.abort();
    };
  }, []);

  const startReport = useCallback(
    async (conversationId: string, pipeline: IntakePipeline) => {
      const controller = new AbortController();
      jobsRef.current.set(conversationId, { pipeline, controller });
      const set = (run: IntakeReportRun) => setRuns((prev) => ({ ...prev, [conversationId]: run }));
      set({ status: 'running', progress: null });
      try {
        const content = await runIntakePipeline(pipeline, {
          signal: controller.signal,
          onProgress: (progress) => set({ status: 'running', progress }),
        });
        const generatedAt = new Date().toISOString();
        const report: IntakeReport = {
          messageId: `${REPORT_MESSAGE_PREFIX}${conversationId}-${generatedAt}`,
          content,
          document: {
            filename: `informe-${generatedAt.slice(0, 10)}.md`,
            size: content.length,
            chunks: 1,
            uploadedAt: generatedAt,
            textPreview: content.slice(0, 2000),
            extractedText: content,
          },
        };
        persistReport(conversationId, report);
        set({ status: 'done', report });
        onSettled();
      } catch (error) {
        set({
          status: 'error',
          error,
          detail: error instanceof IntakePipelineError ? error.message : null,
          stopped: controller.signal.aborted,
        });
      }
    },
    [onSettled],
  );

  const stopReport = useCallback((conversationId: string) => {
    jobsRef.current.get(conversationId)?.controller.abort();
  }, []);

  const retryReport = useCallback(
    (conversationId: string) => {
      const job = jobsRef.current.get(conversationId);
      if (job) void startReport(conversationId, job.pipeline);
    },
    [startReport],
  );

  return { runs, startReport, stopReport, retryReport };
}
