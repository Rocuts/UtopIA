'use client';

/**
 * Pregunta al asistente desde un área: abre una consulta con contexto
 * financiero y deja la pregunta escrita en el asistente.
 */
import { useId, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useLanguage } from '@/context/LanguageContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { FIELD } from './field';

interface AskAssistantProps {
  /** Sobre qué se puede preguntar en esta área. */
  hint: string;
  placeholder: string;
}

export function AskAssistant({ hint, placeholder }: AskAssistantProps) {
  const { language } = useLanguage();
  const es = language === 'es';
  const router = useRouter();
  const { setActiveCaseType, setActiveMode, startNewConsultation, setPendingChatSeed } = useWorkspace();
  const [question, setQuestion] = useState('');
  const id = useId();

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (trimmed) setPendingChatSeed(trimmed);
    setQuestion('');
    setActiveCaseType('general_chat');
    setActiveMode('chat');
    startNewConsultation('financial-intelligence');
    router.push('/workspace');
  };

  return (
    <form onSubmit={submit} className="mt-14 max-w-2xl">
      <h2 className="font-heading text-xl text-n-1000">
        <label htmlFor={id}>{es ? 'Preguntar al asistente' : 'Ask the assistant'}</label>
      </h2>
      <p id={`${id}-hint`} className="mt-1 text-sm text-n-700">{hint}</p>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row">
        <input
          id={id}
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={placeholder}
          aria-describedby={`${id}-hint`}
          className={cn(FIELD, 'min-w-0 sm:flex-1')}
        />
        <Button type="submit" variant="secondary">{es ? 'Preguntar' : 'Ask'}</Button>
      </div>
    </form>
  );
}
