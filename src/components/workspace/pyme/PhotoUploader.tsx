'use client';

/**
 * Leer una factura o un cuaderno con foto: sube la imagen, consulta el
 * resultado del OCR y confirma lo leído. Nada se da por leído ni por guardado
 * si el servidor no lo dijo.
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { ENLACE_SUELTO, cop, fechaCivil } from './ui';

type Stage = 'capture' | 'reading' | 'ok' | 'saved';
type Fallo = 'peso' | 'formato' | 'sin_conexion' | 'lectura';

/** Renglón leído por el OCR, tal como lo devuelve GET /api/pyme/uploads/[id]. */
interface PolledEntry {
  id: string;
  entryDate: string;
  description: string;
  kind: 'ingreso' | 'egreso';
  amount: number;
  category: string | null;
}

/** Espera máxima de la lectura antes de decir que no se pudo. */
const POLL_DEADLINE_MS = 90_000;
const POLL_INTERVAL_MS = 2_000;
const MAX_FILE_SIZE = 4 * 1024 * 1024;

const FALLOS: Record<Fallo, { es: string; en: string }> = {
  peso: {
    es: 'La foto pesa más de 4 MB. Tómela con menos calidad o elija otra.',
    en: 'The photo is larger than 4 MB. Take it at a lower quality or choose another.',
  },
  formato: {
    es: 'Ese archivo no es una foto. Use JPG, PNG, WEBP o HEIC.',
    en: 'That file is not a photo. Use JPG, PNG, WEBP or HEIC.',
  },
  sin_conexion: {
    es: 'Sin conexión no se puede leer la foto. Mientras tanto, anote el valor a mano.',
    en: 'Photos cannot be read offline. Meanwhile, enter the amount by hand.',
  },
  lectura: {
    es: 'No se pudo leer la foto. Tómela de cerca y con buena luz, o anote el valor a mano.',
    en: 'The photo could not be read. Take it up close in good light, or enter the amount by hand.',
  },
};

export function PhotoUploader({
  bookId,
  onUploadsComplete,
}: {
  bookId: string;
  onUploadsComplete?: () => void;
}) {
  const { language } = useLanguage();
  const es = language === 'es';
  const [stage, setStage] = useState<Stage>('capture');
  const [fallo, setFallo] = useState<Fallo | null>(null);
  const [entries, setEntries] = useState<PolledEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const uploadIdRef = useRef<string | null>(null);

  const stopPolling = () => {
    if (timerRef.current) clearInterval(timerRef.current);
  };
  useEffect(() => stopPolling, []);

  const fail = (f: Fallo) => {
    stopPolling();
    setFallo(f);
    setStage('capture');
  };

  const startUpload = async (file: File) => {
    setFallo(null);
    if (file.size > MAX_FILE_SIZE) return fail('peso');
    if (!file.type.startsWith('image/')) return fail('formato');
    if (!navigator.onLine) return fail('sin_conexion');
    setStage('reading');
    try {
      const fd = new FormData();
      fd.append('bookId', bookId);
      fd.append('file', file);
      const res = await fetch('/api/pyme/uploads', { method: 'POST', body: fd });
      const json = (await res.json()) as { ok: boolean; uploadId?: string };
      if (!res.ok || !json.ok || !json.uploadId) throw new Error('upload_failed');
      uploadIdRef.current = json.uploadId;

      const startedAt = Date.now();
      timerRef.current = setInterval(async () => {
        if (Date.now() - startedAt > POLL_DEADLINE_MS) return fail('lectura');
        try {
          const pr = await fetch(`/api/pyme/uploads/${uploadIdRef.current}`);
          const pj = (await pr.json()) as {
            ok: boolean;
            upload?: { ocrStatus: string };
            entries?: PolledEntry[];
          };
          if (!pj.ok || !pj.upload) return;
          if (pj.upload.ocrStatus === 'failed') return fail('lectura');
          if (pj.upload.ocrStatus !== 'done') return;
          // Terminó sin leer ningún renglón: es un fallo, no un éxito vacío.
          if (!pj.entries?.length) return fail('lectura');
          stopPolling();
          setEntries(pj.entries);
          setStage('ok');
          onUploadsComplete?.();
        } catch {
          // Se reintenta en la siguiente consulta, hasta el plazo.
        }
      }, POLL_INTERVAL_MS);
    } catch {
      fail('lectura');
    }
  };

  // Confirma los borradores de ESTA foto: los informes sólo suman lo confirmado.
  const confirmUpload = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(false);
    try {
      const res = await fetch('/api/pyme/entries/bulk', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId, uploadId: uploadIdRef.current ?? undefined }),
      });
      const json = (await res.json()) as { ok: boolean };
      if (!res.ok || !json.ok) throw new Error('confirm_failed');
      setStage('saved');
      onUploadsComplete?.();
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  };

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void startUpload(file);
  };

  if (stage === 'ok') {
    return (
      <div className="max-w-xl">
        <p role="status" className="text-lg text-n-1000">
          {es
            ? `Leímos ${entries.length} ${entries.length === 1 ? 'renglón' : 'renglones'}. Compárelos con la factura antes de guardar.`
            : `We read ${entries.length} ${entries.length === 1 ? 'line' : 'lines'}. Check them against the invoice before saving.`}
        </p>
        <table className="tabla mt-3">
          <thead>
            <tr>
              <th scope="col">{es ? 'Qué fue' : 'Item'}</th>
              <th scope="col">{es ? 'Fecha' : 'Date'}</th>
              <th scope="col" className="cifra">{es ? 'Valor' : 'Amount'}</th>
            </tr>
          </thead>
          <tbody className="text-md">
            {entries.map((e) => (
              <tr key={e.id}>
                <th scope="row">
                  {e.description}
                  <span className="mt-0.5 block text-n-700">
                    {e.kind === 'ingreso' ? (es ? 'Venta' : 'Sale') : es ? 'Gasto' : 'Expense'}
                    {e.category && `, ${e.category}`}
                  </span>
                </th>
                <td className="whitespace-nowrap">{fechaCivil(e.entryDate, language)}</td>
                <td className="cifra">{cop(Number(e.amount), language)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Button size="lg" loading={saving} onClick={() => void confirmUpload()}>
            {es ? 'Guardar en mi libro' : 'Save in my book'}
          </Button>
          <Link href={`/workspace/pyme/${bookId}?ver=revisar`} className={ENLACE_SUELTO}>
            {es ? 'Corregir algo' : 'Correct something'}
          </Link>
        </div>
        {saveError && (
          <p role="alert" className="mt-3 text-md text-danger">
            {es
              ? 'No se pudo guardar. Revise la conexión e intente de nuevo.'
              : 'It could not be saved. Check the connection and try again.'}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-md">
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={onFile}
        aria-label={es ? 'Tomar foto' : 'Take photo'}
      />
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={onFile}
        aria-label={es ? 'Elegir una foto' : 'Choose a photo'}
      />
      <div role="status" className="text-lg leading-normal text-n-700">
        {stage === 'reading'
          ? es
            ? 'Leyendo la foto. Puede tardar hasta un minuto y medio; no cierre esta página.'
            : 'Reading the photo. It can take up to a minute and a half; keep this page open.'
          : stage === 'saved'
            ? es
              ? 'Guardado en su libro.'
              : 'Saved in your book.'
            : es
              ? 'Tómele una foto a la factura o al cuaderno. Leemos la fecha, el detalle y el valor, y usted los revisa antes de guardar.'
              : 'Take a photo of the invoice or notebook. We read the date, item and amount, and you check them before saving.'}
      </div>
      {fallo && (
        <p role="alert" className="mt-3 text-md text-danger">
          {FALLOS[fallo][language]}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button
          variant="secondary"
          size="lg"
          loading={stage === 'reading'}
          onClick={() => cameraRef.current?.click()}
        >
          {stage === 'reading'
            ? es ? 'Leyendo' : 'Reading'
            : stage === 'saved'
              ? es ? 'Tomar otra foto' : 'Take another photo'
              : es ? 'Tomar foto' : 'Take photo'}
        </Button>
        {stage !== 'reading' && (
          <Button variant="secondary" size="lg" onClick={() => fileRef.current?.click()}>
            {es ? 'Elegir una foto' : 'Choose a photo'}
          </Button>
        )}
      </div>
    </div>
  );
}
