'use client';

import { Working } from './Conversation';

const LABELS: Record<string, { es: string; en: string }> = {
  classifying: { es: 'Leyendo la consulta', en: 'Reading the question' },
  enhancing: { es: 'Precisando la pregunta', en: 'Refining the question' },
  routing: { es: 'Buscando las normas y los documentos', en: 'Looking up rules and documents' },
  agent_working: {
    es: 'Buscando las normas y los documentos',
    en: 'Looking up rules and documents',
  },
  synthesizing: { es: 'Redactando la respuesta', en: 'Writing the answer' },
};

export function TypingIndicator({
  language,
  progressStatus,
  detail,
  areas = [],
}: {
  language: 'es' | 'en';
  progressStatus?: string;
  /** Texto de avance ya legible; tiene prioridad sobre `progressStatus`. */
  detail?: string | null;
  /** Especialidades que se están consultando. */
  areas?: string[];
}) {
  const label = detail ?? (LABELS[progressStatus ?? ''] ?? LABELS.classifying)[language];
  return (
    <Working className="py-5">
      {label}
      {areas.length > 0 && ` (${areas.join(', ')})`}
    </Working>
  );
}
