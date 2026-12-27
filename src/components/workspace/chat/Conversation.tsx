'use client';

// Piezas de conversación que comparten el asistente, la consulta de un caso,
// las preguntas sobre el informe y la revisión del balance.

import type { ComponentPropsWithRef, FormEvent, ReactNode, Ref } from 'react';
import { CircleNotchIcon, PaperPlaneRightIcon, StopIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { ReportMarkdown } from '../ReportMarkdown';
import { extractLegalReferences, UNVERIFIED_SOURCE_LABEL } from './utils';

type Lang = 'es' | 'en';

/** Botón de sólo icono: 40px, con su nombre accesible. */
export function IconButton({
  label,
  className,
  children,
  ...props
}: ComponentPropsWithRef<'button'> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-10 shrink-0 items-center justify-center rounded-md text-n-700 transition-colors duration-150',
        'hover:bg-n-100 hover:text-n-1000 disabled:cursor-not-allowed disabled:opacity-50',
        'focus-visible:outline-2 focus-visible:outline-gold-500',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** Un turno: quién habla, la hora y lo que dijo. Sin burbujas ni avatar. */
export function Turn({
  from,
  language,
  time,
  className,
  children,
}: {
  from: 'user' | 'assistant';
  language: Lang;
  time?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const who =
    from === 'user'
      ? language === 'es'
        ? 'Usted'
        : 'You'
      : language === 'es'
        ? 'Asistente'
        : 'Assistant';
  return (
    <article className={cn('border-b border-n-200 py-5 last:border-b-0', className)}>
      <p className="flex justify-between gap-4 text-xs text-n-600">
        <span>{who}</span>
        {time}
      </p>
      <div className="mt-1.5 text-n-1000">{children}</div>
    </article>
  );
}

export function Question({ children, className }: { children: string; className?: string }) {
  return (
    <p className={cn('whitespace-pre-wrap break-words font-medium leading-body', className)}>
      {children}
    </p>
  );
}

/** Respuesta en Markdown. `children` vacío no pinta nada: el avance va aparte. */
export function Answer({ children, className }: { children: string; className?: string }) {
  if (!children.trim()) return null;
  return (
    <ReportMarkdown chat className={className}>
      {children}
    </ReportMarkdown>
  );
}

/** Lo que está haciendo mientras llega la respuesta. */
export function Working({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p role="status" className={cn('flex items-center gap-2 text-sm text-n-700', className)}>
      <CircleNotchIcon
        size={16}
        aria-hidden="true"
        className="shrink-0 animate-spin motion-reduce:animate-none"
      />
      <span>{children}</span>
    </p>
  );
}

/**
 * Normas que el texto cita, con la fuente que el propio texto declara. Las que
 * no dicen a qué norma pertenecen se señalan: nadie las comprobó.
 */
export function CitedNorms({
  text,
  language,
  webSearch = false,
}: {
  text: string;
  language: Lang;
  webSearch?: boolean;
}) {
  const refs = extractLegalReferences(text);
  if (refs.length === 0 && !webSearch) return null;
  const es = language === 'es';
  return (
    <section className="mt-4 border-t border-n-200 pt-3 text-sm">
      {refs.length > 0 && (
        <>
          <h4 className="font-medium text-n-1000">{es ? 'Normas citadas' : 'Cited rules'}</h4>
          <ul className="mt-1">
            {refs.map((ref) => (
              <li key={`${ref.article}-${ref.source}`} className="py-1 text-n-700">
                <span className="font-medium text-n-1000">{ref.article}</span>
                {ref.description && <span>, {ref.description}</span>}
                <span className="block text-xs">
                  {!es && ref.source === UNVERIFIED_SOURCE_LABEL
                    ? 'Rule not identified — unverified citation'
                    : ref.source}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {webSearch && (
        <p className="mt-1 text-n-700">
          {es
            ? 'La respuesta usó también una búsqueda en la web.'
            : 'The answer also used a web search.'}
        </p>
      )}
    </section>
  );
}

/** Caja para escribir: campo, herramientas a la izquierda, enviar o detener a la derecha. */
export function Composer({
  value,
  onValueChange,
  onSubmit,
  onStop,
  busy,
  sendLabel,
  stopLabel,
  tools,
  textareaRef,
  disabled,
  className,
  ...textarea
}: Omit<ComponentPropsWithRef<'textarea'>, 'value' | 'onSubmit' | 'onChange' | 'ref'> & {
  value: string;
  onValueChange: (value: string) => void;
  onSubmit: () => void;
  /** Sin `onStop`, mientras responde el botón de enviar queda ocupado. */
  onStop?: () => void;
  busy: boolean;
  sendLabel: string;
  stopLabel?: string;
  tools?: ReactNode;
  textareaRef?: Ref<HTMLTextAreaElement>;
}) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };
  return (
    <form
      onSubmit={submit}
      className={cn(
        'rounded-md border border-n-500 bg-n-0 focus-within:border-gold-500 focus-within:outline-1 focus-within:outline-gold-500',
        className,
      )}
    >
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        disabled={disabled ?? busy}
        className="styled-scrollbar block w-full resize-none bg-transparent px-3 pt-3 text-md leading-snug text-n-1000 outline-none placeholder:text-n-600 disabled:text-n-600"
        {...textarea}
      />
      <div className="flex items-center gap-1 p-1">
        {tools}
        <span className="flex-1" />
        {busy && onStop ? (
          <IconButton
            label={stopLabel ?? ''}
            onClick={onStop}
            className="border border-n-500 text-n-1000"
          >
            <StopIcon size={16} weight="fill" />
          </IconButton>
        ) : (
          <IconButton
            type="submit"
            label={sendLabel}
            disabled={busy || !value.trim()}
            className="bg-n-900 text-n-0 hover:bg-n-1000 hover:text-n-0"
          >
            {busy ? (
              <CircleNotchIcon size={18} className="animate-spin motion-reduce:animate-none" />
            ) : (
              <PaperPlaneRightIcon size={18} />
            )}
          </IconButton>
        )}
      </div>
    </form>
  );
}
