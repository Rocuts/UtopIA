'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import type { FactFormState } from '@/lib/facts/panel-helpers';
import { cn } from '@/lib/utils';
import { controlClass, Notice } from '../accounting/ui';

const labelClass = 'mb-1 block text-xs font-medium text-n-700';

export function FactForm({
  initial,
  submitting,
  error,
  language,
  isEdit,
  onSubmit,
  onCancel,
}: {
  initial: FactFormState;
  submitting: boolean;
  error: string | null;
  language: 'es' | 'en';
  isEdit: boolean;
  onSubmit: (form: FactFormState) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<FactFormState>(initial);
  const set = <K extends keyof FactFormState>(k: K, v: FactFormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const isDonation = form.kind === 'donation';
  const t = (es: string, en: string) => (language === 'es' ? es : en);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(form);
      }}
      className="grid max-w-3xl gap-4 sm:grid-cols-3"
    >
      <div>
        <label htmlFor="fact-kind" className={labelClass}>{t('Tipo de dato', 'Fact type')}</label>
        <select
          id="fact-kind"
          value={form.kind}
          onChange={(e) => set('kind', e.target.value as FactFormState['kind'])}
          className={controlClass}
          disabled={isEdit}
        >
          <option value="narrative">{t('Hecho del negocio', 'Business event')}</option>
          <option value="donation">{t('Donación (Art. 257 E.T.)', 'Donation (Art. 257 E.T.)')}</option>
        </select>
      </div>

      <div className="sm:col-span-2">
        <label htmlFor="fact-title" className={labelClass}>{t('Título', 'Title')}</label>
        <input
          id="fact-title"
          // El formulario abre arriba de la tabla: el foco lleva hasta él.
          autoFocus
          className={controlClass}
          value={form.title}
          onChange={(e) => set('title', e.target.value)}
          required
          maxLength={200}
        />
      </div>

      {isDonation && (
        <>
          <div>
            <label htmlFor="fact-period" className={labelClass}>{t('Año gravable (obligatorio)', 'Tax year (required)')}</label>
            <input
              id="fact-period"
              className={cn(controlClass, 'tabular-nums')}
              value={form.fiscalPeriod}
              onChange={(e) => set('fiscalPeriod', e.target.value)}
              disabled={isEdit}
              maxLength={8}
              inputMode="numeric"
              placeholder="2026"
            />
          </div>
          <div>
            <label htmlFor="fact-amount" className={labelClass}>{t('Monto donado en pesos (obligatorio)', 'Donated amount in COP (required)')}</label>
            <input
              id="fact-amount"
              className={cn(controlClass, 'text-right tabular-nums')}
              value={form.montoPesos}
              onChange={(e) => set('montoPesos', e.target.value)}
              required
              inputMode="decimal"
              placeholder="1.500.000,00"
            />
          </div>
          <div>
            <label htmlFor="fact-article" className={labelClass}>{t('Artículo del E.T.', 'E.T. article')}</label>
            <input
              id="fact-article"
              className={cn(controlClass, 'tabular-nums')}
              value={form.articulo}
              onChange={(e) => set('articulo', e.target.value)}
            />
          </div>
        </>
      )}

      <div className="sm:col-span-3">
        <label htmlFor="fact-body" className={labelClass}>{t('Descripción', 'Description')}</label>
        <textarea
          id="fact-body"
          className={cn(controlClass, 'h-auto min-h-24 resize-y py-2')}
          value={form.body}
          onChange={(e) => set('body', e.target.value)}
          required
        />
        {isEdit && (
          <p className="mt-1 text-xs text-n-700">
            {t(
              'El tipo y el año no cambian al editar: se guarda una versión nueva del mismo dato.',
              'Type and year stay fixed when editing: a new version of the same fact is saved.',
            )}
          </p>
        )}
      </div>

      {error && (
        <div className="sm:col-span-3">
          <Notice alert>{error}</Notice>
        </div>
      )}

      <div className="flex gap-2 sm:col-span-3">
        <Button type="submit" loading={submitting}>{t('Guardar dato', 'Save fact')}</Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={submitting}>{t('Cancelar', 'Cancel')}</Button>
      </div>
    </form>
  );
}
