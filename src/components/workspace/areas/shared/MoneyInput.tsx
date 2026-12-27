'use client';

/**
 * Campo de pesos: muestra separadores de miles y acepta la cifra con el formato
 * del idioma (`1.200.000,50` en español) o sólo dígitos. Vacío es `null`.
 */
import { useState, type InputHTMLAttributes } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';
import { FIELD } from './field';
import { moneyToText, textToMoney } from './money-text';

interface MoneyInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number | null;
  onChange: (next: number | null) => void;
}

export function MoneyInput({ value, onChange, className, ...rest }: MoneyInputProps) {
  const { language } = useLanguage();
  // Lo que se está escribiendo; `null` cuando el campo no tiene el foco.
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && draft.trim() !== '' && value === null;

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-invalid={invalid || undefined}
      value={draft ?? moneyToText(value, language)}
      onFocus={() => setDraft(moneyToText(value, language))}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(textToMoney(e.target.value, language));
      }}
      className={cn(FIELD, 'text-right tabular-nums', invalid && 'border-danger', className)}
    />
  );
}
