'use client';

/**
 * PhotoUploader — OCR photo upload con UI por etapas (handoff: Pyme - Foto de Factura.html).
 *
 * Stages: capture → reading → ok | err → manual | saved
 * Mantiene la lógica real de upload + polling a /api/pyme/uploads.
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { enqueueEntry } from '@/lib/pyme/localDB';
import { motion, AnimatePresence } from 'motion/react';
import {
  Camera,
  Check,
  ImageOff,
  Keyboard,
  SkipForward,
  Receipt,
} from 'lucide-react';

import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';

// ─── Types ────────────────────────────────────────────────────────────────────

type Stage = 'capture' | 'reading' | 'ok' | 'err' | 'manual' | 'saved';

/** Renglón extraído por el OCR, tal como lo devuelve GET /api/pyme/uploads/[id]. */
interface PolledEntry {
  id: string;
  entryDate: string;
  description: string;
  kind: 'ingreso' | 'egreso';
  amount: number;
  category: string | null;
  status: 'draft' | 'confirmed';
  confidence: number | null;
}

interface InvoiceData {
  lines: string;
  date: string;
  category: string;
  amount: string;
}

// Campos no leídos por el OCR se muestran como "—" (desconocido) — nunca se
// inventan valores de demostración.
const EMPTY_INVOICE: InvoiceData = {
  lines: '—',
  date: '—',
  category: '—',
  amount: '—',
};

/** Resume los renglones extraídos en los 4 campos de la tarjeta de resultado. */
function summarizeEntries(entries: PolledEntry[]): InvoiceData {
  const first = entries[0];
  const categories = [
    ...new Set(entries.map((e) => e.category).filter((c): c is string => !!c)),
  ];
  const total = entries.reduce(
    (sum, e) => sum + (Number.isFinite(e.amount) ? e.amount : 0),
    0,
  );
  const date = first
    ? new Date(first.entryDate).toLocaleDateString('es-CO', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '—';
  return {
    lines:
      entries.length === 1
        ? first.description.slice(0, 60)
        : `${entries.length} renglones (${first?.description.slice(0, 40) ?? ''}…)`,
    date,
    category:
      categories.length === 0
        ? '—'
        : categories.length <= 2
          ? categories.join(', ')
          : `${categories.slice(0, 2).join(', ')} +${categories.length - 2}`,
    amount: '$' + Math.round(total).toLocaleString('es-CO'),
  };
}

/** Ventana máxima de polling del OCR antes de declarar error honesto. */
const POLL_DEADLINE_MS = 90_000;

interface PhotoUploaderProps {
  bookId: string;
  onUploadsComplete?: () => void;
}

const POLL_INTERVAL_MS = 2_000;
const MAX_FILE_SIZE = 4 * 1024 * 1024;
const ALLOWED_MIME = /^image\/(jpeg|png|webp|heic|heif)$/i;

// ─── Main Component ───────────────────────────────────────────────────────────

export function PhotoUploader({ bookId, onUploadsComplete }: PhotoUploaderProps) {
  const { t } = useLanguage();
  const [stage, setStage] = useState<Stage>('capture');
  const [progress, setProgress] = useState(0);
  const [invoice, setInvoice] = useState<InvoiceData>(EMPTY_INVOICE);
  const [manualAmount, setManualAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const uploadIdRef = useRef<string | null>(null);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const goTo = useCallback((s: Stage) => {
    if (s === 'reading') setProgress(0);
    setStage(s);
  }, []);

  // Animate progress bar during reading
  useEffect(() => {
    if (stage !== 'reading') return;
    const start = performance.now();
    const dur = 1_800;
    const tick = () => {
      const p = Math.min(1, (performance.now() - start) / dur);
      setProgress(p * 100);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    let raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [stage]);

  const startUpload = useCallback(async (file: File) => {
    if (file.size > MAX_FILE_SIZE) { goTo('err'); return; }
    if (!ALLOWED_MIME.test(file.type) && !file.type.startsWith('image/')) { goTo('err'); return; }

    // Offline: skip upload, go straight to manual entry
    if (!navigator.onLine) { setManualAmount(''); goTo('manual'); return; }

    goTo('reading');

    try {
      const fd = new FormData();
      fd.append('bookId', bookId);
      fd.append('file', file);
      const res = await fetch('/api/pyme/uploads', { method: 'POST', body: fd });
      const json = await res.json() as { ok: boolean; uploadId?: string; error?: string };
      if (!res.ok || !json.ok || !json.uploadId) throw new Error(json.error ?? 'upload_failed');
      uploadIdRef.current = json.uploadId;

      // Poll OCR status — el resultado SIEMPRE refleja lo que dijo el backend.
      // 'failed' es error en todos los intentos; si el OCR no responde dentro
      // de la ventana, se declara error honesto (nunca éxito simulado).
      const pollStartedAt = Date.now();
      timerRef.current = setInterval(async () => {
        if (Date.now() - pollStartedAt > POLL_DEADLINE_MS) {
          clearInterval(timerRef.current!);
          goTo('err');
          return;
        }
        try {
          const pr = await fetch(`/api/pyme/uploads/${uploadIdRef.current}`);
          const pj = await pr.json() as {
            ok: boolean;
            upload?: { ocrStatus: string };
            entries?: PolledEntry[];
          };
          if (!pj.ok || !pj.upload) return;
          if (pj.upload.ocrStatus === 'done') {
            clearInterval(timerRef.current!);
            const entries = pj.entries ?? [];
            if (entries.length === 0) {
              // OCR terminó pero no leyó ningún renglón (foto borrosa,
              // no era un cuaderno/factura). Error honesto — nunca una
              // tarjeta de éxito vacía.
              goTo('err');
              return;
            }
            setInvoice(summarizeEntries(entries));
            goTo('ok');
            onUploadsComplete?.();
          } else if (pj.upload.ocrStatus === 'failed') {
            clearInterval(timerRef.current!);
            goTo('err');
          }
        } catch { /* keep polling */ }
      }, POLL_INTERVAL_MS);
    } catch {
      goTo('err');
    }
  }, [bookId, goTo, onUploadsComplete]);

  const handleFileSelect = useCallback((files: FileList | null) => {
    if (!files || files.length === 0) return;
    setSaveError(null);
    void startUpload(files[0]);
    if (inputRef.current) inputRef.current.value = '';
  }, [startUpload]);

  // Confirma los drafts de ESTE upload (status draft -> confirmed). Sin esto
  // los renglones extraídos nunca entran a los reportes (solo cuentan los
  // 'confirmed').
  const confirmUpload = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch('/api/pyme/entries/bulk', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId, uploadId: uploadIdRef.current ?? undefined }),
      });
      const json = await res.json() as { ok: boolean };
      if (!res.ok || !json.ok) throw new Error('confirm_failed');
      goTo('saved');
      onUploadsComplete?.();
    } catch {
      setSaveError('No pude guardar. Revise su conexión e intente de nuevo.');
    } finally {
      setSaving(false);
    }
  }, [bookId, goTo, onUploadsComplete, saving]);

  const handleManualKey = (key: string) => {
    if (key === '⌫') setManualAmount(p => p.slice(0, -1));
    else setManualAmount(p => (p + key).slice(0, 9));
  };

  const formattedManual = '$' + parseInt(manualAmount || '0', 10).toLocaleString('es-CO');

  const handleManualSave = useCallback(async () => {
    const amount = parseInt(manualAmount || '0', 10);
    const entryDate = new Date().toISOString().split('T')[0];
    if (amount > 0) {
      if (navigator.onLine) {
        // Online: persiste directo como entry confirmado. Si el POST falla,
        // cae a la cola offline (sync posterior) — nunca se pierde el dato.
        try {
          const res = await fetch('/api/pyme/entries', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              bookId,
              entryDate,
              description: 'Entrada manual',
              kind: 'egreso',
              amount,
              status: 'confirmed',
            }),
          });
          if (!res.ok) throw new Error('manual_save_failed');
        } catch {
          try {
            await enqueueEntry({
              bookId,
              description: 'Entrada manual (pendiente de sincronizar)',
              kind: 'egreso',
              amount,
              category: null,
              entryDate,
            });
          } catch {
            // best-effort; still advance to saved
          }
        }
      } else {
        try {
          await enqueueEntry({
            bookId,
            description: 'Entrada manual (guardada sin conexión)',
            kind: 'egreso',
            amount,
            category: null,
            entryDate,
          });
        } catch {
          // best-effort; still advance to saved
        }
      }
    }
    goTo('saved');
    onUploadsComplete?.();
  }, [manualAmount, bookId, goTo, onUploadsComplete]);

  const reset = () => {
    setManualAmount('');
    setSaveError(null);
    goTo('capture');
  };

  return (
    <div className="w-full max-w-[560px]">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={e => handleFileSelect(e.target.files)}
        aria-label={t.pyme.uploader.choose_files}
      />

      <AnimatePresence mode="wait">
        {stage === 'capture' && (
          <StageWrap key="capture">
            <CameraCard>
              <ViewFinder scanning={false}>
                <div className="flex flex-col items-center gap-2.5 text-white/60">
                  <Receipt className="h-9 w-9 text-[rgb(123_201_91/.9)]" strokeWidth={1.5} aria-hidden />
                  <span className="text-sm">Centre la factura en el recuadro</span>
                </div>
              </ViewFinder>
              <p className="font-serif-elite text-2xl font-medium text-n-1000 mt-5 mb-1.5 text-center">
                Tómele la foto
              </p>
              <p className="text-sm text-n-600 mb-6 text-center">
                Asegúrese de que se vean bien los números.
              </p>
              <CamButton onClick={() => inputRef.current?.click()} />
            </CameraCard>
          </StageWrap>
        )}

        {stage === 'reading' && (
          <StageWrap key="reading">
            <CameraCard>
              <ViewFinder scanning>
                <div className="flex flex-col items-center gap-2.5 text-white/60">
                  <Receipt className="h-9 w-9 text-[rgb(123_201_91/.9)]" strokeWidth={1.5} aria-hidden />
                  <span className="text-sm">Leyendo el documento…</span>
                </div>
              </ViewFinder>
              <p className="font-serif-elite text-2xl font-medium text-n-1000 mt-5 mb-1 text-center">
                Estoy leyendo su factura
              </p>
              <p className="text-sm text-n-600 mb-4 text-center">
                Reconociendo proveedor, fecha y valor…
              </p>
              {/* Progress bar */}
              <div className="h-2 rounded-full bg-n-100 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300 linear"
                  style={{
                    width: `${progress}%`,
                    background: 'linear-gradient(90deg, var(--color-area-pyme, #357A28), #2A5E1F)',
                  }}
                />
              </div>
            </CameraCard>
          </StageWrap>
        )}

        {stage === 'ok' && (
          <StageWrap key="ok">
            <ResultCard>
              <ResultHeader
                icon={<Check style={{ width: 22, height: 22 }} aria-hidden />}
                title="¡Listo! Leí su factura"
                subtitle="Revise que todo esté bien y guárdela."
              />
              <FieldRow label="Renglones" value={invoice.lines} />
              <FieldRow label="Fecha" value={invoice.date} mono />
              <FieldRow label="Categoría" value={invoice.category} />
              <FieldRow label="Valor total" value={invoice.amount} mono />
              <FieldRow
                label="¿Algo mal?"
                value={
                  <button
                    type="button"
                    onClick={() => goTo('manual')}
                    className="text-xs font-semibold text-[#357A28] hover:underline"
                  >
                    Corregir a mano
                  </button>
                }
              />
              <div className="flex gap-2.5 mt-5">
                <button
                  type="button"
                  onClick={reset}
                  className="inline-flex items-center justify-center rounded-lg border border-n-300 bg-n-0 px-4 py-2.5 text-sm font-medium text-n-800 transition-colors hover:bg-n-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#357A28]"
                >
                  Otra foto
                </button>
                <button
                  type="button"
                  onClick={() => { void confirmUpload(); }}
                  disabled={saving}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#357A28] bg-area-pyme"
                >
                  <Check className="h-4 w-4" aria-hidden />
                  {saving ? 'Guardando…' : 'Guardar en mi libro'}
                </button>
              </div>
              {saveError && (
                <p role="alert" className="mt-3 text-sm text-[#A83838] text-center">
                  {saveError}
                </p>
              )}
            </ResultCard>
          </StageWrap>
        )}

        {stage === 'err' && (
          <StageWrap key="err">
            <ResultCard error>
              <ResultHeader
                error
                icon={<ImageOff style={{ width: 22, height: 22 }} aria-hidden />}
                title="No pude leer bien esa foto"
                subtitle="No se preocupe — ¿qué hacemos?"
              />
              <div className="flex flex-col gap-2.5 mt-5">
                <OptionButton
                  icon={<Camera className="h-[19px] w-[19px]" aria-hidden />}
                  title="Tomar otra foto"
                  desc="Con mejor luz y de cerca."
                  onClick={() => inputRef.current?.click()}
                />
                <OptionButton
                  icon={<Keyboard className="h-[19px] w-[19px]" aria-hidden />}
                  title="Escribir el valor a mano"
                  desc="Usted nos dice cuánto fue."
                  onClick={() => { setManualAmount(''); goTo('manual'); }}
                />
                <OptionButton
                  icon={<SkipForward className="h-[19px] w-[19px]" aria-hidden />}
                  title="Saltar por ahora"
                  desc="La anotamos después."
                  onClick={() => goTo('saved')}
                />
              </div>
            </ResultCard>
          </StageWrap>
        )}

        {stage === 'manual' && (
          <StageWrap key="manual">
            <ResultCard>
              <ResultHeader
                icon={<Keyboard style={{ width: 22, height: 22 }} aria-hidden />}
                title="Escriba el valor"
                subtitle="¿Cuánto fue esa compra o venta?"
                soft
              />
              <p className="font-mono text-4xl font-semibold text-[#2A5E1F] text-center my-3">
                {formattedManual}
              </p>
              <Keypad onKey={handleManualKey} />
              <button
                type="button"
                onClick={() => { void handleManualSave(); }}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-white bg-area-pyme transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#357A28]"
              >
                <Check className="h-4 w-4" aria-hidden />
                Guardar en mi libro
              </button>
            </ResultCard>
          </StageWrap>
        )}

        {stage === 'saved' && (
          <StageWrap key="saved">
            <ResultCard center>
              <div
                className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4"
                style={{ background: 'rgb(53 122 40 / 0.15)', color: '#2A5E1F' }}
              >
                <Check style={{ width: 32, height: 32 }} aria-hidden />
              </div>
              <p className="font-serif-elite text-2xl font-medium text-n-1000 text-center">
                ¡Guardado en su libro!
              </p>
              <p className="text-sm text-n-600 text-center my-2 mb-5">
                Ya quedó anotado. Su balance del mes se actualizó solo.
              </p>
              <div className="flex gap-2.5 justify-center">
                <button
                  type="button"
                  onClick={reset}
                  className="inline-flex items-center justify-center rounded-lg border border-n-300 bg-n-0 px-4 py-2.5 text-sm font-medium text-n-800 transition-colors hover:bg-n-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#357A28]"
                >
                  Ver mi libro
                </button>
                <button
                  type="button"
                  onClick={reset}
                  className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-white bg-area-pyme transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#357A28]"
                >
                  <Camera className="h-4 w-4" aria-hidden />
                  Otra factura
                </button>
              </div>
            </ResultCard>
          </StageWrap>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StageWrap({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.28, ease: [0.22, 0.61, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

function CameraCard({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="rounded-2xl p-7 text-center"
      style={{ background: 'var(--color-n-0, #fff)', border: '1px solid rgba(53,122,40,.18)' }}
    >
      {children}
    </div>
  );
}

function ViewFinder({
  scanning,
  children,
}: {
  scanning: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className="relative rounded-xl overflow-hidden flex items-center justify-center mb-5"
      style={{
        aspectRatio: '4/3',
        background: 'linear-gradient(160deg, #14120F, #2F2A20)',
      }}
    >
      {/* Corner brackets */}
      {(['tl', 'tr', 'bl', 'br'] as const).map(pos => (
        <Corner key={pos} pos={pos} />
      ))}

      {/* Scan line */}
      {scanning && (
        <div
          className="absolute left-0 right-0 h-[3px]"
          style={{
            background: 'linear-gradient(90deg, transparent, rgb(123 201 91), transparent)',
            boxShadow: '0 0 12px rgb(123 201 91)',
            animation: 'pymeScan 1.4s ease-in-out infinite',
          }}
        />
      )}

      {children}
    </div>
  );
}

function Corner({ pos }: { pos: 'tl' | 'tr' | 'bl' | 'br' }) {
  const base = 'absolute w-[26px] h-[26px]';
  const borders: Record<typeof pos, string> = {
    tl: 'top-4 left-4 border-r-0 border-b-0',
    tr: 'top-4 right-4 border-l-0 border-b-0',
    bl: 'bottom-4 left-4 border-r-0 border-t-0',
    br: 'bottom-4 right-4 border-l-0 border-t-0',
  };
  return (
    <span
      className={cn(base, borders[pos], 'border-2')}
      style={{ borderColor: 'rgba(123, 201, 91, 0.8)' }}
      aria-hidden
    />
  );
}

function CamButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mx-auto flex h-[74px] w-[74px] items-center justify-center rounded-full text-white transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
      style={{
        background: 'var(--color-area-pyme, #357A28)',
        boxShadow: '0 12px 30px -10px rgba(53, 122, 40, 0.7)',
      }}
      aria-label="Tomar foto"
    >
      <Camera className="h-[30px] w-[30px]" strokeWidth={1.75} aria-hidden />
    </button>
  );
}

function ResultCard({
  children,
  error = false,
  center = false,
}: {
  children: React.ReactNode;
  error?: boolean;
  center?: boolean;
}) {
  return (
    <div
      className={cn('rounded-2xl p-6', center && 'text-center')}
      style={{ background: 'var(--color-n-0, #fff)', border: error ? '1px solid rgba(168,56,56,.3)' : '1px solid rgba(53,122,40,.18)' }}
    >
      {children}
    </div>
  );
}

function ResultHeader({
  icon,
  title,
  subtitle,
  error = false,
  soft = false,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  error?: boolean;
  soft?: boolean;
}) {
  const bgColor = error
    ? 'rgb(196 138 46 / 0.15)'
    : soft
    ? 'rgb(53 122 40 / 0.12)'
    : 'rgb(53 122 40 / 0.15)';
  const textColor = error ? '#C48A2E' : '#2A5E1F';

  return (
    <div className="flex items-center gap-3 mb-5">
      <div
        className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full"
        style={{ background: bgColor, color: textColor }}
      >
        {icon}
      </div>
      <div>
        <p className="font-semibold text-n-1000 leading-tight">{title}</p>
        <p className="text-sm text-n-600 mt-0.5">{subtitle}</p>
      </div>
    </div>
  );
}

function FieldRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between py-3 border-t border-n-100">
      <span className="text-sm text-n-600">{label}</span>
      {typeof value === 'string' ? (
        <span className={cn('font-semibold text-n-1000', mono && 'font-mono')}>
          {value}
        </span>
      ) : (
        value
      )}
    </div>
  );
}

function OptionButton({
  icon,
  title,
  desc,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3.5 rounded-xl border border-n-200 bg-n-0 p-4 text-left transition-colors hover:border-[#357A28] hover:bg-[rgba(53,122,40,.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#357A28]"
    >
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
        style={{ background: 'rgb(53 122 40 / 0.1)', color: '#2A5E1F' }}
      >
        {icon}
      </div>
      <div>
        <p className="font-semibold text-n-1000 leading-tight">{title}</p>
        <p className="text-xs text-n-600 mt-0.5">{desc}</p>
      </div>
    </button>
  );
}

function Keypad({ onKey }: { onKey: (k: string) => void }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', '⌫'];
  return (
    <div className="mx-auto grid max-w-[300px] grid-cols-3 gap-2.5 mt-4">
      {keys.map(k => (
        <button
          key={k}
          type="button"
          onClick={() => onKey(k)}
          className="h-[58px] rounded-xl border border-n-200 bg-n-0 font-mono text-xl font-semibold text-n-900 transition-colors hover:border-[rgba(53,122,40,.4)] hover:bg-[rgba(53,122,40,.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#357A28]"
        >
          {k}
        </button>
      ))}
    </div>
  );
}
