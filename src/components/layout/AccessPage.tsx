'use client';

import { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { CAMPO, ETIQUETA } from '@/components/privacy/estilos';
import { useLanguage } from '@/context/LanguageContext';
import { Header } from './Header';

/** Marco de ingreso, registro y recuperación: una columna, el formulario primero. */
export function AccessPage({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-n-0">
      <Header simple />
      <main className="mx-auto w-full max-w-[26rem] px-5 pt-10 pb-20 md:pt-16">{children}</main>
    </div>
  );
}

export function AccessTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <>
      <h1 className="font-heading text-4xl leading-tight text-n-1000">{title}</h1>
      {children && <p className="mt-3 text-md leading-normal text-n-700">{children}</p>}
    </>
  );
}

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
  id: string;
  label: string;
  hint?: string;
  onValue: (value: string) => void;
};

export function Field({ id, label, hint, onValue, type = 'text', ...input }: FieldProps) {
  const es = useLanguage().language === 'es';
  const [visible, setVisible] = useState(false);
  const secret = type === 'password';
  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <label htmlFor={id} className={ETIQUETA}>{label}</label>
        {secret && (
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={
              visible
                ? es ? `Ocultar ${label.toLowerCase()}` : `Hide ${label.toLowerCase()}`
                : es ? `Mostrar ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`
            }
            className="-my-2.5 inline-flex h-10 items-center rounded-xs text-sm text-n-700 underline underline-offset-4 hover:text-n-1000 focus-visible:outline-2 focus-visible:outline-gold-500"
          >
            {visible ? (es ? 'Ocultar' : 'Hide') : es ? 'Mostrar' : 'Show'}
          </button>
        )}
      </div>
      <input
        {...input}
        id={id}
        type={secret && visible ? 'text' : type}
        onChange={(e) => onValue(e.target.value)}
        aria-describedby={hint ? `${id}-ayuda` : undefined}
        className={`${CAMPO} mt-2 h-11`}
      />
      {hint && <p id={`${id}-ayuda`} className="mt-1.5 text-sm text-n-700">{hint}</p>}
    </div>
  );
}
