'use client';

/**
 * ImportStatementDialog — importa el extracto de una cuenta bancaria en CSV
 * (`POST /api/accounting/banking/imports`, JSON con el archivo en base64).
 * Se monta al abrirlo: cada apertura empieza limpia.
 */

import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { trapTabKey } from '@/hooks/useFocusTrap';
import type { BankAccountRow } from '@/lib/accounting/banking/types';
import { cn } from '@/lib/utils';
import { Notice } from '../accounting/ui';

interface Props {
  bankAccount: BankAccountRow;
  onClose: () => void;
  /** Tras una importación correcta, al cerrar el diálogo. */
  onImported: () => void;
}

interface ImportResult {
  /** `null` = el servidor no lo informó. */
  imported: number | null;
  duplicates: number | null;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      // Quitar el prefijo «data:…;base64,»
      const base64 = (reader.result as string).split(',')[1];
      if (!base64) reject(new Error('empty_file'));
      else resolve(base64);
    };
    reader.onerror = () => reject(new Error('read_failed'));
    reader.readAsDataURL(file);
  });
}

export function ImportStatementDialog({ bankAccount, onClose, onImported }: Props) {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (!el.open) el.showModal();
    return () => el.close();
  }, []);

  // Tras importar, cualquier forma de cerrar refresca la tabla.
  const close = result ? onImported : onClose;

  function pickFile(incoming: File | null) {
    if (!incoming) return;
    if (!incoming.name.toLowerCase().endsWith('.csv')) {
      setError(
        es
          ? 'El extracto debe ser un archivo CSV. Descárguelo del banco en ese formato.'
          : 'The statement must be a CSV file. Download it from the bank in that format.',
      );
      return;
    }
    setError(null);
    setFile(incoming);
  }

  async function handleSubmit() {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const contentBase64 = await readFileAsBase64(file);
      const res = await fetch('/api/accounting/banking/imports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankAccountId: bankAccount.id, filename: file.name, contentBase64 }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        transactionCount?: number;
        duplicatesSkipped?: number;
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.message ?? data.error ?? `Error ${res.status}`);
      setResult({ imported: data.transactionCount ?? null, duplicates: data.duplicatesSkipped ?? null });
    } catch (err) {
      const reason = err instanceof Error ? err.message : '';
      setError(es ? `No se importó el extracto. ${reason}` : `The statement was not imported. ${reason}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      data-lenis-prevent
      onKeyDown={(e) => {
        if (e.key === 'Tab') trapTabKey(e, e.currentTarget);
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!loading) close();
      }}
      className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-lg rounded-md border border-n-400 bg-n-0 p-0 text-n-1000 shadow-e3 backdrop:bg-black/60"
    >
      <div className="px-6 pt-5">
        <h2 id={titleId} className="font-heading text-xl text-n-1000">
          {es ? 'Importar extracto' : 'Import statement'}
        </h2>
        <p className="mt-1 text-sm text-n-700">
          {bankAccount.bankName}, {es ? 'cuenta' : 'account'} {bankAccount.accountNumber}
        </p>
      </div>

      <div className="px-6 py-5 text-sm">
        {result ? (
          <p role="status" className="leading-body">
            {result.imported === null
              ? es ? 'Extracto importado.' : 'Statement imported.'
              : es
                ? `Se importaron ${result.imported} movimientos.`
                : `${result.imported} movements imported.`}
            {result.duplicates !== null && result.duplicates > 0 &&
              (es
                ? ` Se omitieron ${result.duplicates} que ya estaban.`
                : ` ${result.duplicates} already present were skipped.`)}
          </p>
        ) : (
          <>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                pickFile(e.dataTransfer.files[0] ?? null);
              }}
              className={cn(
                'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-md border border-dashed px-4 py-5',
                dragging ? 'border-gold-500 bg-selected' : 'border-n-400',
              )}
            >
              <Button variant="secondary" disabled={loading} onClick={() => fileInputRef.current?.click()}>
                {file ? (es ? 'Cambiar archivo' : 'Change file') : es ? 'Elegir archivo' : 'Choose file'}
              </Button>
              <p className={cn('min-w-0 break-words', file ? 'text-n-1000' : 'text-n-700')}>
                {file ? file.name : es ? 'CSV, o arrástrelo hasta aquí' : 'CSV, or drag it here'}
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                aria-label={es ? 'Extracto bancario en CSV' : 'Bank statement as CSV'}
                className="hidden"
                onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              />
            </div>
            {error && (
              <div className="mt-4">
                <Notice alert>{error}</Notice>
              </div>
            )}
          </>
        )}
      </div>

      <div className="flex justify-end gap-2 border-t border-n-200 px-6 py-4">
        {result ? (
          <Button onClick={close}>{es ? 'Ver la conciliación' : 'See the reconciliation'}</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={loading}>{t.accounting.cancel}</Button>
            <Button onClick={() => void handleSubmit()} loading={loading} disabled={!file}>
              {es ? 'Importar extracto' : 'Import statement'}
            </Button>
          </>
        )}
      </div>
    </dialog>
  );
}
