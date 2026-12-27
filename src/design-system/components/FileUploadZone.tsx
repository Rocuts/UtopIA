'use client';

import { useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';

interface FileUploadZoneProps {
  accept?: string;
  onUpload: (file: File) => Promise<void>;
  maxSizeMB?: number;
  label?: string;
  sublabel?: string;
  disabled?: boolean;
  className?: string;
  children?: React.ReactNode;
}

const COPY = {
  es: {
    label: 'Arrastre su archivo aquí',
    sublabel: 'o elíjalo de su computador',
    choose: 'Elegir archivo',
    uploading: 'Procesando {name}…',
    done: '{name}, {size}. Archivo recibido.',
    tooBig: 'El archivo pesa más de {max} MB. Cargue uno más liviano o divídalo.',
    failed: 'No se pudo cargar el archivo. Inténtelo de nuevo.',
  },
  en: {
    label: 'Drop your file here',
    sublabel: 'or pick it from your computer',
    choose: 'Choose file',
    uploading: 'Processing {name}…',
    done: '{name}, {size}. File received.',
    tooBig: 'The file is larger than {max} MB. Upload a lighter one or split it.',
    failed: 'The file could not be uploaded. Try again.',
  },
} as const;

type Status =
  | { kind: 'idle' }
  | { kind: 'uploading'; name: string }
  | { kind: 'done'; name: string; size: number }
  | { kind: 'error'; message: string };

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Zona de carga: arrastrar o elegir un archivo. No muestra avance que no mide. */
export function FileUploadZone({
  accept = '.csv,.xlsx,.xls,.pdf,.docx,.doc,.jpg,.jpeg,.png',
  onUpload,
  maxSizeMB = 100,
  label,
  sublabel,
  disabled = false,
  className,
  children,
}: FileUploadZoneProps) {
  const { language } = useLanguage();
  const t = COPY[language];
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const uploading = status.kind === 'uploading';

  const process = async (file: File | undefined) => {
    if (!file || disabled || uploading) return;
    if (file.size > maxSizeMB * 1024 * 1024) {
      setStatus({ kind: 'error', message: t.tooBig.replace('{max}', String(maxSizeMB)) });
      return;
    }
    setStatus({ kind: 'uploading', name: file.name });
    try {
      await onUpload(file);
      setStatus({ kind: 'done', name: file.name, size: file.size });
    } catch (err) {
      setStatus({
        kind: 'error',
        message: err instanceof Error && err.message ? err.message : t.failed,
      });
    }
  };

  return (
    <div className={cn('w-full', className)}>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void process(e.dataTransfer.files[0]);
        }}
        className={cn(
          'rounded-md border border-dashed px-5 py-8 text-center',
          dragging ? 'border-gold-500 bg-selected' : 'border-n-400 bg-n-50',
        )}
      >
        <p className="text-md font-medium text-n-1000">{label ?? t.label}</p>
        <p id={hintId} className="mt-1 text-sm text-n-700">
          {sublabel ?? t.sublabel}
        </p>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void process(file);
          }}
          className="hidden"
          disabled={disabled || uploading}
          aria-label={label ?? t.label}
          tabIndex={-1}
        />
        <Button
          variant="secondary"
          className="mt-4"
          disabled={disabled}
          loading={uploading}
          aria-describedby={hintId}
          onClick={() => inputRef.current?.click()}
        >
          {t.choose}
        </Button>
        {children}
      </div>

      <div aria-live="polite">
        {status.kind === 'uploading' && (
          <p className="mt-2 text-sm text-n-700">{t.uploading.replace('{name}', status.name)}</p>
        )}
        {status.kind === 'done' && (
          <p className="mt-2 break-words text-sm text-n-1000">
            {t.done.replace('{name}', status.name).replace('{size}', formatSize(status.size))}
          </p>
        )}
        {status.kind === 'error' && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {status.message}
          </p>
        )}
      </div>
    </div>
  );
}
