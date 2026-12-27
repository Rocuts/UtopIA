'use client';

/** Formulario y avance que comparten Análisis fiscal y Caja y contingencias. */

import type { ReactNode } from 'react';

import { Button } from '@/components/ui/Button';
import { UnitConfirmationPanel } from '@/components/workspace/intake/UnitConfirmationPanel';
import type { useDocumentExtraction } from '@/components/workspace/intake/useDocumentExtraction';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';
import { List, Notice } from './report-ui';

export const FIELD =
  'w-full rounded-md border border-n-400 bg-n-0 px-3 text-sm text-n-1000 placeholder:text-n-600 focus-visible:border-n-700 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-gold-500';

export function Field({
  id,
  label,
  className,
  children,
}: {
  id: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-n-1000">
        {label}
      </label>
      {children}
    </div>
  );
}

type Extraction = ReturnType<typeof useDocumentExtraction>;

/** Texto del balance listo para analizar; vacío mientras falte leerlo o confirmar su unidad. */
export function readyBalance({ status, extracted, unitConfirmation }: Extraction['state']): string {
  if (status !== 'done' || !extracted) return '';
  if (extracted.unit?.requiresConfirmation || unitConfirmation.status === 'confirming') return '';
  return extracted.rawText;
}

/** Archivo del balance: se lee en el servidor, igual que en el resto de la aplicación. */
export function BalanceFile({ id, extraction }: { id: string; extraction: Extraction }) {
  const { t } = useLanguage();
  const copy = t.elite.areas.escudo.balanceFile;
  const { state, uploadAndExtract, confirmUnit } = extraction;
  const busy = state.status === 'uploading' || state.status === 'extracting';
  const empty = state.status === 'done' && !state.extracted?.rawText.trim();
  const reasons = state.extracted?.ingestErrors ?? [];

  return (
    <div className="space-y-3">
      <Field id={id} label={copy.label}>
        <input
          id={id}
          type="file"
          accept=".csv,.xlsx,.xls,.pdf,.docx,.txt"
          disabled={busy}
          aria-describedby={`${id}-estado`}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void uploadAndExtract(file);
          }}
          className={cn(
            FIELD,
            'h-11 cursor-pointer py-1.5 pl-1.5 file:mr-3 file:h-7.5 file:cursor-pointer file:rounded-sm file:border-0 file:bg-n-200 file:px-3 file:text-sm file:font-semibold file:text-n-1000 disabled:opacity-60',
          )}
        />
        <p id={`${id}-estado`} role="status" className="mt-1.5 text-sm text-n-700">
          {state.status === 'uploading'
            ? copy.uploading.replace('{n}', String(Math.round(state.progress)))
            : state.status === 'extracting'
              ? copy.reading
              : state.status === 'done' && !empty
                ? copy.ready.replace('{file}', state.fileName)
                : copy.help}
        </p>
      </Field>
      {(state.status === 'error' || empty) && (
        <p role="alert" className="text-sm text-danger">
          {empty ? copy.empty : `${copy.error} ${state.error ?? ''}`}
        </p>
      )}
      {reasons.length > 0 && (
        <Notice role="alert" title={t.elite.areas.escudo.fiscalAgent.blockedReasonsTitle}>
          <List items={reasons} />
        </Notice>
      )}
      {state.extracted?.unit && (
        <UnitConfirmationPanel
          unit={state.extracted.unit}
          status={state.unitConfirmation.status}
          error={state.unitConfirmation.error}
          onConfirm={(unidad) => void confirmUnit(unidad)}
          t={t.niifIntake}
        />
      )}
    </div>
  );
}

type StageEvent = { stage: string; status: string };

/** Avance real del análisis: una barra y el estado de cada paso. */
export function RunProgress({
  title,
  stages,
  events,
  cancelLabel,
  onCancel,
}: {
  title: string;
  stages: readonly { key: string; label: string }[];
  events: readonly StageEvent[];
  cancelLabel: string;
  onCancel: () => void;
}) {
  const { t } = useLanguage();
  const copy = t.elite.areas.escudo.stageStatus;
  const completed = events.filter((e) => e.status === 'completed').length;
  const percent = Math.round((completed / stages.length) * 100);
  const statusOf = (stage: string) => {
    const has = (status: string) => events.some((e) => e.stage === stage && e.status === status);
    if (has('completed')) return 'completed';
    if (has('failed')) return 'failed';
    if (has('skipped')) return 'skipped';
    if (has('started')) return 'started';
    return 'pending';
  };

  return (
    <section aria-label={title} className="max-w-2xl">
      <div className="flex items-center justify-between gap-4">
        <h2 role="status" className="font-heading text-xl leading-display text-n-1000">
          {title}
        </h2>
        <Button variant="secondary" onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
      <div
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={title}
        className="mt-4 h-1 bg-n-200"
      >
        <div
          className="h-full bg-n-900 transition-[width] duration-200 motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
      <ul className="mt-4 text-sm">
        {stages.map(({ key, label }) => {
          const status = statusOf(key);
          return (
            <li key={key} className="flex justify-between gap-4 border-b border-n-200 py-2">
              <span className={status === 'pending' ? 'text-n-700' : 'text-n-1000'}>{label}</span>
              <span
                className={cn(
                  status === 'failed' ? 'font-semibold text-danger' : 'text-n-700',
                  status === 'started' && 'font-semibold text-n-1000',
                )}
              >
                {copy[status]}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function RunError({
  title,
  error,
  reasonsTitle,
  reasons = [],
  retryLabel,
  onRetry,
}: {
  title: string;
  error: string;
  reasonsTitle: string;
  reasons?: string[];
  retryLabel: string;
  onRetry: () => void;
}) {
  return (
    <section role="alert" aria-label={title} className="max-w-2xl space-y-4">
      <h2 className="font-heading text-xl leading-display text-danger">{title}</h2>
      <p className="text-md leading-body text-n-1000">{error}</p>
      {reasons.length > 0 && (
        <Notice title={reasonsTitle}>
          <List items={reasons} />
        </Notice>
      )}
      <Button onClick={onRetry}>{retryLabel}</Button>
    </section>
  );
}
