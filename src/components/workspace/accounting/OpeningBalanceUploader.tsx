'use client';

/**
 * OpeningBalanceUploader — carga del balance de prueba como asiento de apertura.
 *
 * El archivo se envía tal cual a `/api/accounting/opening-balance`: lo lee el
 * servidor, que además comprueba cada cuenta contra el plan de cuentas y
 * devuelve las advertencias que aquí se listan.
 */

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { cn } from '@/lib/utils';
import {
  normalizeOpeningBalanceResponse,
  type OpeningBalanceUiResult,
} from './opening-balance-response';
import { activePeriodOf, fetchPeriods } from './periods';
import { controlClass, Field, LinkButton, LoadingRows, Notice, PeriodOptions, TextLink } from './ui';

// El servidor no lee `.xls` (formato antiguo): no se ofrece.
const ACCEPT =
  '.csv,.txt,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv';
const MAX_BYTES = 5 * 1024 * 1024;

const loadPeriods = (signal: AbortSignal) => fetchPeriods(undefined, signal);

export function OpeningBalanceUploader() {
  const { t, language } = useLanguage();
  const router = useRouter();
  const ac = t.accounting;
  const es = language === 'es';

  const inputRef = useRef<HTMLInputElement>(null);

  const { data, loading, error: periodsError, reload } = useAsyncResource(loadPeriods);
  const periods = data ?? [];
  const [chosenPeriod, setChosenPeriod] = useState<string | null>(null);
  const periodId = chosenPeriod ?? activePeriodOf(periods)?.id ?? '';

  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<OpeningBalanceUiResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // ─── File handling ───────────────────────────────────────────────────────
  const acceptFile = useCallback(
    (f: File | null) => {
      setError(null);
      setResult(null);
      if (!f) {
        setFile(null);
        return;
      }
      if (f.size > MAX_BYTES) {
        setError(
          es
            ? 'El archivo pesa más de 5 MB. Quite hojas que no sean del balance y vuelva a elegirlo.'
            : 'The file is larger than 5 MB. Remove sheets that are not part of the balance and choose it again.',
        );
        return;
      }
      setFile(f);
    },
    [es],
  );

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLElement>) => {
      e.preventDefault();
      setDrag(false);
      const f = e.dataTransfer.files?.[0] ?? null;
      acceptFile(f);
    },
    [acceptFile],
  );

  const onPick = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0] ?? null;
      acceptFile(f);
    },
    [acceptFile],
  );

  const clearFile = useCallback(() => {
    setFile(null);
    setResult(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
  }, []);

  // ─── Submit ──────────────────────────────────────────────────────────────
  const submit = useCallback(async () => {
    if (!file || !periodId) return;
    setSubmitting(true);
    setError(null);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('periodId', periodId);
      const res = await fetch('/api/accounting/opening-balance', {
        method: 'POST',
        body: fd,
      });
      const json = normalizeOpeningBalanceResponse(res.ok, await res.json().catch(() => null));
      if (!json.ok) {
        setError(json.error ?? ac.errorGeneric);
      } else {
        setResult(json);
        router.refresh();
      }
    } catch {
      setError(ac.errorGeneric);
    } finally {
      setSubmitting(false);
    }
  }, [file, periodId, ac.errorGeneric, router]);

  if (loading) return <LoadingRows label={ac.loading} />;

  if (periodsError) {
    return (
      <Notice alert action={<Button variant="secondary" onClick={() => void reload()}>{ac.retry}</Button>}>
        {es
          ? 'No se pudieron cargar los periodos, y los saldos se registran en uno. Revise la conexión y vuelva a intentar.'
          : 'The periods could not be loaded, and the balances are recorded in one. Check your connection and try again.'}
      </Notice>
    );
  }

  if (periods.length === 0) {
    return (
      <div className="max-w-2xl">
        <p className="text-md leading-body text-n-700">
          {es
            ? 'Los saldos iniciales se registran en un periodo y este año no hay ninguno creado. Abra uno y vuelva a esta pantalla.'
            : 'Opening balances are recorded in a period and none has been created this year. Open one and come back.'}
        </p>
        <div className="mt-4">
          <LinkButton href="/workspace/contabilidad/periodos" variant="primary">
            {es ? 'Abrir un periodo' : 'Open a period'}
          </LinkButton>
        </div>
      </div>
    );
  }

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <Field label={ac.period} htmlFor="opening-balance-period" className="sm:w-72">
        <select
          id="opening-balance-period"
          className={controlClass}
          value={periodId}
          onChange={(e) => setChosenPeriod(e.target.value)}
        >
          <option value="" disabled>{ac.selectPeriod}</option>
          <PeriodOptions periods={periods} />
        </select>
      </Field>

      <div>
        <p id="opening-balance-file-label" className="mb-1 text-xs font-medium text-n-700">
          {es ? 'Balance de prueba' : 'Trial balance'}
        </p>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
          className={cn(
            'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-md border border-dashed px-4 py-5',
            drag ? 'border-gold-500 bg-selected' : 'border-n-400',
          )}
        >
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            onChange={onPick}
            className="hidden"
            aria-hidden="true"
            tabIndex={-1}
          />
          <Button
            variant="secondary"
            aria-describedby="opening-balance-file-label"
            onClick={() => inputRef.current?.click()}
            disabled={submitting}
          >
            {file ? (es ? 'Cambiar archivo' : 'Change file') : es ? 'Elegir archivo' : 'Choose file'}
          </Button>
          <div className="min-w-0 text-sm">
            {drag ? (
              <p className="text-n-1000">{ac.uploadCsvDrop}</p>
            ) : file ? (
              <p className="break-words text-n-1000">
                {file.name}
                <span className="ml-2 tabular-nums text-n-700">
                  {(file.size / 1024).toLocaleString(es ? 'es-CO' : 'en-US', { maximumFractionDigits: 1 })} KB
                </span>
              </p>
            ) : (
              <p className="text-n-700">{ac.uploadCsvHint}</p>
            )}
          </div>
          {file && (
            <Button variant="ghost" onClick={clearFile} disabled={submitting} className="ml-auto">
              {es ? 'Quitar' : 'Remove'}
            </Button>
          )}
        </div>
        <p className="mt-1 text-xs text-n-700">
          {es
            ? 'Si trae columnas NIT y Centro de costo, cada saldo queda con el suyo cuando ya está creado.'
            : 'If it has NIT and Cost center columns, each balance is linked to its own when it already exists.'}
        </p>
      </div>

      {error && <Notice alert>{error}</Notice>}

      {result ? (
        <section aria-live="polite">
          <h2 className="font-heading text-xl text-n-1000">
            {result.inserted === null
              ? es ? 'Saldos iniciales cargados' : 'Opening balances loaded'
              : es
                ? `Saldos iniciales cargados: ${result.inserted.toLocaleString('es-CO')} líneas`
                : `Opening balances loaded: ${result.inserted.toLocaleString('en-US')} lines`}
          </h2>
          {result.warnings.length > 0 && (
            <>
              <h3 className="mt-4 text-sm font-semibold text-n-1000">{ac.warnings}</h3>
              <ul className="mt-1 divide-y divide-n-200 border-y border-n-200 text-sm text-n-800">
                {result.warnings.map((w, i) => (
                  <li key={`${w}-${i}`} className="py-2">{w}</li>
                ))}
              </ul>
            </>
          )}
          <p className="mt-4 text-sm">
            <TextLink href="/workspace/contabilidad/asientos">
              {es ? 'Ver el asiento de apertura' : 'See the opening entry'}
            </TextLink>
          </p>
        </section>
      ) : (
        <div className="flex gap-2">
          <Button onClick={submit} loading={submitting} disabled={!file || !periodId}>
            {ac.loadOpening}
          </Button>
          <Button
            variant="secondary"
            onClick={() => router.push('/workspace/contabilidad')}
            disabled={submitting}
          >
            {ac.cancel}
          </Button>
        </div>
      )}
    </div>
  );
}
