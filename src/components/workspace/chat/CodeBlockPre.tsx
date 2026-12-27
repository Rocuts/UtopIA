'use client';

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { CheckIcon, CopyIcon } from '@/components/ui/icons';
import { useLanguage } from '@/context/LanguageContext';

/** Bloque de código con su botón de copiar. */
export function CodeBlockPre({ children }: { children?: ReactNode }) {
  const { language } = useLanguage();
  const [copied, setCopied] = useState(false);
  const preRef = useRef<HTMLPreElement>(null);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(preRef.current?.innerText ?? '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* sin permiso de portapapeles: el texto sigue seleccionable */
    }
  }, []);

  const label = copied
    ? language === 'es'
      ? 'Copiado'
      : 'Copied'
    : language === 'es'
      ? 'Copiar'
      : 'Copy';

  return (
    <div className="relative my-4">
      <pre ref={preRef} className="pr-12 text-sm">
        {children}
      </pre>
      <button
        type="button"
        onClick={handleCopy}
        className="absolute right-1 top-1 inline-flex size-8 items-center justify-center rounded-xs text-n-700 hover:bg-n-200 hover:text-n-1000 focus-visible:outline-2 focus-visible:outline-gold-500"
        aria-label={label}
        title={label}
      >
        {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
      </button>
    </div>
  );
}
