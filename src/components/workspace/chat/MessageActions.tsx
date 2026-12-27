'use client';

import { useState, useCallback, useMemo } from 'react';
import {
  ArrowsClockwiseIcon,
  CheckIcon,
  CopyIcon,
  FilePdfIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from '@/components/ui/icons';
import { useToast } from '@/design-system/components/Toast';
import { exportConversationPDF } from '@/lib/export/pdf-export';
import { inferTitle } from '@/lib/storage/conversation-history';
import { IconButton } from './Conversation';
import { loadFeedback, saveFeedback, type FeedbackValue } from './utils';
import type { ChatMessage } from '../types';

interface MessageActionsProps {
  message: ChatMessage;
  language: 'es' | 'en';
  useCase: string;
  canRegenerate: boolean;
  onRegenerate: () => void;
}

export function MessageActions({
  message,
  language,
  useCase,
  canRegenerate,
  onRegenerate,
}: MessageActionsProps) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackValue>(() => loadFeedback(message.id));

  const labels = useMemo(() => ({
    copy: language === 'es' ? 'Copiar' : 'Copy',
    regen: language === 'es' ? 'Volver a responder' : 'Answer again',
    up: language === 'es' ? 'La respuesta sirve' : 'The answer helps',
    down: language === 'es' ? 'La respuesta no sirve' : 'The answer does not help',
    exp: language === 'es' ? 'Descargar PDF' : 'Download PDF',
    copied: language === 'es' ? 'Copiado' : 'Copied',
    thanksUp: language === 'es' ? 'Calificación guardada' : 'Rating saved',
    thanksDown: language === 'es' ? 'Calificación guardada' : 'Rating saved',
    exported: language === 'es' ? 'PDF descargado' : 'PDF downloaded',
    copyFailed: language === 'es' ? 'No se pudo copiar' : 'Could not copy',
    exportFailed: language === 'es' ? 'No se pudo crear el PDF' : 'Could not create the PDF',
  }), [language]);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      toast('success', labels.copied);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast('error', labels.copyFailed);
    }
  }, [message.content, toast, labels.copied, labels.copyFailed]);

  const handleFeedback = useCallback((value: 'up' | 'down') => {
    const next: FeedbackValue = feedback === value ? null : value;
    setFeedback(next);
    saveFeedback(message.id, next);
    if (next) toast('success', next === 'up' ? labels.thanksUp : labels.thanksDown);
  }, [feedback, message.id, toast, labels.thanksUp, labels.thanksDown]);

  const handleExport = useCallback(() => {
    try {
      exportConversationPDF({
        title: inferTitle([{ id: message.id, role: 'assistant', content: message.content }]),
        useCase,
        messages: [{ id: message.id, role: 'assistant', content: message.content }],
        language,
      });
      toast('success', labels.exported);
    } catch {
      toast('error', labels.exportFailed);
    }
  }, [message.id, message.content, useCase, language, toast, labels.exported, labels.exportFailed]);

  return (
    <div
      className="-ml-2.5 mt-2 flex items-center"
      role="toolbar"
      aria-label={language === 'es' ? 'Acciones del mensaje' : 'Message actions'}
    >
      <IconButton label={copied ? labels.copied : labels.copy} onClick={handleCopy}>
        {copied ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
      </IconButton>
      <IconButton label={labels.exp} onClick={handleExport}>
        <FilePdfIcon size={18} />
      </IconButton>
      {canRegenerate && (
        <IconButton label={labels.regen} onClick={onRegenerate}>
          <ArrowsClockwiseIcon size={18} />
        </IconButton>
      )}
      <IconButton
        label={labels.up}
        aria-pressed={feedback === 'up'}
        onClick={() => handleFeedback('up')}
      >
        <ThumbsUpIcon size={18} weight={feedback === 'up' ? 'fill' : 'regular'} />
      </IconButton>
      <IconButton
        label={labels.down}
        aria-pressed={feedback === 'down'}
        onClick={() => handleFeedback('down')}
      >
        <ThumbsDownIcon size={18} weight={feedback === 'down' ? 'fill' : 'regular'} />
      </IconButton>
    </div>
  );
}
