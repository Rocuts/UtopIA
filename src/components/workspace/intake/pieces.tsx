'use client';

/** Piezas comunes de los formularios de un caso nuevo. */

import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { FileUploadZone } from '@/design-system/components/FileUploadZone';
import { dict } from '@/lib/i18n/dictionaries';
import { cn } from '@/lib/utils';
import type { FieldConfidence, useDocumentExtraction } from './useDocumentExtraction';

export type IntakeCommon = (typeof dict)['es']['intake']['common'];

const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500';

export const FIELD =
  'h-10 w-full rounded-sm border border-n-400 bg-n-0 px-3 text-md text-n-1000 placeholder:text-n-500 ' +
  'hover:border-n-700 focus:border-gold-500 aria-invalid:border-danger';
export const TEXTAREA = `${FIELD} h-auto py-2 leading-body`;
export const LABEL = 'mb-1.5 block text-sm font-medium text-n-1000';
export const TEXT_BUTTON = `rounded-xs text-sm font-medium text-n-1000 underline underline-offset-4 decoration-n-400 hover:decoration-n-1000 ${FOCUS}`;

export function StepHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div>
      <h3 className="font-heading text-xl text-n-1000">{title}</h3>
      {children && <p className="mt-1 max-w-[62ch] text-sm leading-body text-n-700">{children}</p>}
    </div>
  );
}

/** Marca, junto a la etiqueta, de dónde salió un dato y si hay que verificarlo. */
export function SourceNote({ level, c }: { level?: FieldConfidence; c: IntakeCommon }) {
  if (!level || level === 'none') return null;
  return (
    <span className="ml-2 text-xs font-normal text-n-700">
      {level === 'high' ? c.confHigh : c.confMedium}
    </span>
  );
}

/** Aclaración junto a la etiqueta: «opcional». */
export function Hint({ children }: { children: ReactNode }) {
  return <span className="ml-1 text-sm font-normal text-n-700">{children}</span>;
}

/** Opciones cortas en línea. */
export function Options<T extends string | number | boolean>({
  labelledBy,
  options,
  isActive,
  onPick,
  disabled,
}: {
  labelledBy: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  isActive: (value: T) => boolean;
  onPick: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div role="group" aria-labelledby={labelledBy} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          disabled={disabled}
          aria-pressed={isActive(o.value)}
          onClick={() => onPick(o.value)}
          className={cn(
            'h-10 rounded-sm border px-3.5 text-sm text-n-1000 disabled:text-n-600',
            FOCUS,
            isActive(o.value)
              ? 'border-n-1000 bg-selected font-medium'
              : 'border-n-400 bg-n-0 hover:border-n-700',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Opciones que necesitan explicación: una por renglón, como en una lista impresa. */
export function ChoiceList<T extends string | number>({
  labelledBy,
  options,
  isActive,
  onPick,
  multiple = false,
}: {
  labelledBy: string;
  options: ReadonlyArray<{ value: T; label: string; detail?: ReactNode }>;
  isActive: (value: T) => boolean;
  onPick: (value: T) => void;
  multiple?: boolean;
}) {
  return (
    <div role="group" aria-labelledby={labelledBy} className="border-t border-n-900">
      {options.map((o) => {
        const active = isActive(o.value);
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={active}
            onClick={() => onPick(o.value)}
            className={cn(
              'flex w-full items-start gap-3 border-b border-n-200 px-2 py-3 text-left',
              FOCUS,
              active ? 'bg-selected' : 'hover:bg-n-50',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border bg-n-0',
                multiple ? 'rounded-xs' : 'rounded-full',
                active ? 'border-n-1000' : 'border-n-500',
              )}
            >
              {active && <span className={cn('h-2 w-2 bg-n-1000', !multiple && 'rounded-full')} />}
            </span>
            <span className="grid min-w-0 flex-1 gap-x-6 gap-y-0.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <span className={cn('text-md text-n-1000', active && 'font-medium')}>{o.label}</span>
              {o.detail && <span className="text-sm leading-body text-n-700">{o.detail}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Pares dato/valor con renglones de 1px. Un dato que falta se dice, no se inventa. */
export function Facts({
  rows,
  missing,
}: {
  rows: ReadonlyArray<[string, string | null | undefined]>;
  missing: string;
}) {
  return (
    <dl className="border-t border-n-900 text-sm">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 border-b border-n-200 py-2"
        >
          <dt className="text-n-700">{label}</dt>
          <dd className={cn('break-words', value ? 'text-n-1000' : 'text-n-700')}>
            {value || missing}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Lo que se tomó del documento, para revisarlo antes de seguir. */
export function FoundNote({ found, total, c }: { found: number; total: number; c: IntakeCommon }) {
  if (found === 0) return null;
  return (
    <p className="bg-notice px-3 py-2 text-sm text-n-1000">
      {c.fieldsAutoDetected.replace('{n}', String(found)).replace('{total}', String(total))}
    </p>
  );
}

/** Primer paso: cargar el documento o seguir sin él. */
export function IntakeUploadStep({
  extraction,
  subtitle,
  sublabel,
  found,
  total,
  c,
  onSkip,
  keptNote,
  accept = '.pdf,.docx,.doc,.xlsx,.xls,.csv,.jpg,.jpeg,.png',
}: {
  extraction: ReturnType<typeof useDocumentExtraction>;
  subtitle: string;
  sublabel: string;
  found: number;
  total: number;
  c: IntakeCommon;
  onSkip: () => void;
  /** Hay un documento de antes: se puede seguir con él o subir otro. */
  keptNote?: string | null;
  accept?: string;
}) {
  const { state, uploadAndExtract, reset } = extraction;
  const data = state.status === 'done' ? state.extracted : null;

  return (
    <div className="max-w-2xl space-y-5">
      <StepHeading title={c.uploadTitle}>{subtitle}</StepHeading>

      {data ? (
        <div className="space-y-3">
          <dl className="border-t border-n-900 text-sm">
            <Row label={c.fileLabel} value={state.fileName ?? ''} />
            <Row
              label={c.foundLabel}
              value={c.fieldsDetected
                .replace('{n}', String(found))
                .replace('{total}', String(total))}
            />
            {data.isTrialBalance && data.accountsDetected ? (
              <Row label={c.accountsDetected} value={String(data.accountsDetected)} />
            ) : null}
            {data.isTrialBalance && data.pucClasses ? (
              <Row label={c.pucClasses} value={String(data.pucClasses)} />
            ) : null}
            {data.isTrialBalance && data.equationValid !== undefined && (
              <Row
                label={c.equationLabel}
                value={data.equationValid ? c.equationValid : c.equationInvalid}
                tone={data.equationValid ? 'text-success' : 'text-danger'}
              />
            )}
          </dl>
          <button type="button" onClick={reset} className={TEXT_BUTTON}>
            {c.uploadAnother}
          </button>
        </div>
      ) : state.status === 'uploading' || state.status === 'extracting' ? (
        <UploadProgress state={state} c={c} />
      ) : state.status === 'error' ? (
        <div role="alert" className="border border-danger px-4 py-3">
          <p className="text-md text-n-1000">{state.error}</p>
          <Button variant="secondary" className="mt-3" onClick={reset}>
            {c.retry}
          </Button>
        </div>
      ) : (
        <>
          {keptNote && <p className="border-l-2 border-n-900 pl-3 text-md text-n-1000">{keptNote}</p>}
          <FileUploadZone
            accept={accept}
            onUpload={uploadAndExtract}
            maxSizeMB={100}
            label={c.dropzoneLabel}
            sublabel={sublabel}
          />
          {!keptNote && (
            <button type="button" onClick={onSkip} className={TEXT_BUTTON}>
              {c.manualFill}
            </button>
          )}
        </>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  tone = 'text-n-1000',
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 border-b border-n-200 py-2">
      <dt className="text-n-700">{label}</dt>
      <dd className={cn('break-words font-medium', tone)}>{value}</dd>
    </div>
  );
}

/** Avance real de la subida; la lectura del archivo no tiene porcentaje y no se le inventa. */
export function UploadProgress({
  state,
  c,
}: {
  state: { status: string; progress: number };
  c: IntakeCommon;
}) {
  const uploading = state.status === 'uploading';
  return (
    <div role="status" className="border-t border-n-900 pt-3">
      <p className="text-md text-n-1000">
        {uploading ? `${c.uploading} ${Math.round(state.progress)} %` : c.extracting}
      </p>
      {uploading && (
        <div aria-hidden="true" className="mt-2 h-1 w-full bg-n-200">
          <div className="h-full bg-n-900" style={{ width: `${state.progress}%` }} />
        </div>
      )}
    </div>
  );
}
