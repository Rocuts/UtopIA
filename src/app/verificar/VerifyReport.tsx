'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, CircleSlash, HelpCircle, XCircle } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import type { SignedFileReceipt } from '@/lib/reports/file-receipt';
import type { SignedReportDeclaration } from '@/lib/reports/signed-declaration';
import { sha256OfFile } from './file-hash';
import { verificarTexts } from './texts';
import { buildVerifyRequest } from './verify-request';

type ResultKind = 'valid' | 'invalid' | 'unsigned' | 'unknown_key';

type SignedDocument = SignedReportDeclaration | SignedFileReceipt;

/** `fileName`: el resultado es el de un archivo cuya huella se calculó aquí. */
export type VerifyOutcome = { fileName?: string } & (
  | { kind: 'valid'; document: SignedDocument; keyStatus: string }
  | { kind: Exclude<ResultKind, 'valid'> }
);

type Problem = 'unrecognized' | 'fileTooLarge' | 'hashFailed' | 'rateLimited' | 'unavailable';

const MAX_JSON_BYTES = 16_384;
/** El navegador carga el archivo entero en memoria para calcular la huella. */
const MAX_FILE_BYTES = 200 * 1024 * 1024;

const isReceipt = (d: SignedDocument): d is SignedFileReceipt => 'fileSha256' in d.declaration;

const RESULT_STYLE: Record<ResultKind, { icon: typeof CheckCircle2; border: string; iconColor: string }> = {
  valid: { icon: CheckCircle2, border: 'border-l-success', iconColor: 'text-success' },
  invalid: { icon: XCircle, border: 'border-l-danger', iconColor: 'text-danger' },
  unsigned: { icon: CircleSlash, border: 'border-l-n-500', iconColor: 'text-n-700' },
  unknown_key: { icon: HelpCircle, border: 'border-l-warning', iconColor: 'text-n-700' },
};

async function ask(body: object): Promise<VerifyOutcome | Problem> {
  try {
    const res = await fetch('/api/verificar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.status === 429) return 'rateLimited';
    if (res.status === 400) return 'unrecognized';
    if (!res.ok) return 'unavailable';
    const data = (await res.json()) as {
      result: ResultKind;
      document?: SignedDocument;
      keyStatus?: string;
    };
    if (data.result !== 'valid') return { kind: data.result };
    if (!data.document) return 'unavailable';
    return { kind: 'valid', document: data.document, keyStatus: data.keyStatus ?? 'active' };
  } catch {
    return 'unavailable';
  }
}

async function checkFile(file: File): Promise<VerifyOutcome | Problem> {
  if (file.size > MAX_FILE_BYTES) return 'fileTooLarge';
  let fileSha256: string;
  try {
    fileSha256 = await sha256OfFile(file);
  } catch {
    return 'hashFailed';
  }
  const result = await ask({ fileSha256 });
  if (typeof result === 'string') return result;
  // El recibo devuelto tiene que ser el de la huella calculada aquí.
  if (result.kind === 'valid' && (!isReceipt(result.document) || result.document.declaration.fileSha256 !== fileSha256)) {
    return 'unavailable';
  }
  return { ...result, fileName: file.name };
}

function checkText(text: string): Promise<VerifyOutcome | Problem> {
  const body = buildVerifyRequest(text);
  return body ? ask(body) : Promise.resolve('unrecognized');
}

async function checkUpload(file: File): Promise<VerifyOutcome | Problem> {
  if (!/\.json$/i.test(file.name)) return checkFile(file);
  return file.size > MAX_JSON_BYTES ? 'fileTooLarge' : checkText(await file.text());
}

function resultTextKey(outcome: VerifyOutcome): keyof typeof verificarTexts.es.results {
  if (outcome.fileName !== undefined && outcome.kind === 'valid') return 'file_valid';
  if (outcome.fileName !== undefined && outcome.kind === 'invalid') return 'file_invalid';
  if (outcome.kind === 'valid' && isReceipt(outcome.document)) return 'receipt_valid';
  return outcome.kind;
}

function downloadJson(document_: SignedDocument) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(document_, null, 2)], { type: 'application/json' }),
  );
  const link = window.document.createElement('a');
  link.href = url;
  const file = isReceipt(document_) ? `-${document_.declaration.fileSha256.slice(0, 8)}` : '';
  link.download = `verificacion-${document_.declaration.reportId}${file}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export function VerifyResult({ outcome, language }: { outcome: VerifyOutcome; language: 'es' | 'en' }) {
  const t = verificarTexts[language];
  const style = RESULT_STYLE[outcome.kind];
  const Icon = style.icon;
  const text = t.results[resultTextKey(outcome)];

  return (
    <section className={`rounded-xl border border-n-300 border-l-4 ${style.border} bg-n-0 p-5`}>
      <h2 className="flex items-center gap-2.5 text-lg font-semibold text-n-1000">
        <Icon aria-hidden="true" className={`h-5 w-5 shrink-0 ${style.iconColor}`} />
        {text.title}
      </h2>
      {outcome.fileName !== undefined && (
        <p className="mt-2 break-all text-sm font-medium text-n-1000">{outcome.fileName}</p>
      )}
      <p className="mt-2 text-sm leading-relaxed text-n-800">{text.body}</p>

      {outcome.kind === 'valid' && (
        <ValidDetail document={outcome.document} keyStatus={outcome.keyStatus} language={language} />
      )}
    </section>
  );
}

/** Rótulo, valor y si va en monoespaciada. */
type Row = [string, string, boolean];

const FORMAT_NAME = { pdf: 'PDF', xlsx: 'Excel' } as const;

const bytes = (n: number, language: 'es' | 'en') =>
  `${n.toLocaleString(language === 'es' ? 'es-CO' : 'en-US')} bytes`;

function ValidDetail({
  document,
  keyStatus,
  language,
}: {
  document: SignedDocument;
  keyStatus: string;
  language: 'es' | 'en';
}) {
  const t = verificarTexts[language];
  const d = document.declaration;
  const receipt = isReceipt(document) ? document.declaration : null;
  const issued = new Intl.DateTimeFormat(language === 'es' ? 'es-CO' : 'en-US', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'America/Bogota',
  }).format(new Date(d.issuedAt));
  const fileRows: Row[] = receipt
    ? [
        [t.fields.file, `${FORMAT_NAME[receipt.fileFormat]}, ${bytes(receipt.fileSize, language)}`, false],
        [t.fields.fileSha256, receipt.fileSha256, true],
        [t.fields.reportHash, receipt.reportHash, true],
      ]
    : [];
  const periodRows: Row[] = 'period' in d ? [[t.fields.period, d.period ?? t.noPeriod, false]] : [];
  const rows: Row[] = [
    [t.fields.status, t.statuses[d.status], false],
    ...periodRows,
    [t.fields.issuedAt, `${issued} (${t.issuedNote})`, false],
    [t.fields.reportId, d.reportId, true],
    ...fileRows,
    [t.fields.contractVersion, d.contractVersion, true],
    [
      t.fields.kid,
      keyStatus === 'retired' ? `${document.signature.kid} (${t.retiredKey})` : document.signature.kid,
      true,
    ],
  ];

  return (
    <>
      {d.status === 'borrador' && (
        <p className="mt-4 flex items-start gap-2 rounded-lg border border-n-300 bg-n-100 p-3 text-sm font-medium text-n-1000">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-n-800" />
          {receipt ? t.draftFile : t.draft}
        </p>
      )}

      {!receipt && (
        <div className="mt-4 rounded-lg border border-n-300 bg-n-100 p-4">
          <h3 className="text-sm font-semibold text-n-1000">{t.compareTitle}</h3>
          <p className="mt-1 text-sm leading-relaxed text-n-800">{t.compareBody}</p>
          <p className="mt-3 text-xs font-medium text-n-700">{t.fields.reportHash}</p>
          <p className="mt-0.5 break-all font-mono text-sm text-n-1000">{d.reportHash}</p>
        </div>
      )}

      <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-[max-content_1fr]">
        {rows.map(([label, value, mono]) => (
          <div key={label} className="contents">
            <dt className="text-sm text-n-700">{label}</dt>
            <dd className={`-mt-2 text-sm text-n-1000 sm:mt-0 ${mono ? 'break-all font-mono' : ''}`}>{value}</dd>
          </div>
        ))}
      </dl>

      <button
        type="button"
        onClick={() => downloadJson(document)}
        className="mt-5 rounded-lg border border-n-500 bg-n-0 px-4 py-2 text-sm font-semibold text-n-800 hover:bg-n-100 hover:text-n-1000 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-n-1000"
      >
        {t.download}
      </button>
      <p className="mt-1.5 text-xs text-n-700">{t.downloadHint}</p>
    </>
  );
}

export function VerifyReport() {
  const { language, setLanguage } = useLanguage();
  const t = verificarTexts[language];
  const id = useId();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [outcome, setOutcome] = useState<VerifyOutcome | null>(null);
  const [dragging, setDragging] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  // Una respuesta lenta no debe pisar la de una consulta posterior.
  const latest = useRef(0);

  // El resultado queda bajo los dos formularios: en pantallas pequeñas no se vería.
  useEffect(() => {
    if (problem || outcome) resultRef.current?.scrollIntoView({ block: 'nearest' });
  }, [problem, outcome]);

  async function run(check: () => Promise<VerifyOutcome | Problem>) {
    const turn = ++latest.current;
    setBusy(true);
    setProblem(null);
    setOutcome(null);
    const result = await check();
    if (turn !== latest.current) return;
    setBusy(false);
    if (typeof result === 'string') setProblem(result);
    else setOutcome(result);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!busy) void run(() => checkText(text));
  }

  function onFile(file: File | undefined) {
    if (file) void run(() => checkUpload(file));
  }

  return (
    <main lang={language} className="mx-auto min-h-screen w-full max-w-2xl px-5 py-10 sm:py-16">
      <header className="flex items-center justify-between">
        <span className="text-xl font-semibold text-n-1000">{t.brand}</span>
        <div role="group" aria-label={t.languageLabel} className="flex gap-1">
          {(['es', 'en'] as const).map((l) => (
            <button
              key={l}
              type="button"
              lang={l}
              aria-pressed={language === l}
              onClick={() => setLanguage(l)}
              className={`rounded-md px-2.5 py-1 text-sm focus-visible:outline-2 focus-visible:outline-n-1000 ${
                language === l ? 'bg-n-200 font-semibold text-n-1000' : 'text-n-700 hover:text-n-1000'
              }`}
            >
              {l === 'es' ? 'Español' : 'English'}
            </button>
          ))}
        </div>
      </header>

      <h1 className="mt-10 text-3xl font-semibold text-n-1000">{t.title}</h1>
      <p className="mt-3 text-base leading-relaxed text-n-800">{t.intro}</p>

      <section className="mt-8">
        <h2 className="text-lg font-semibold text-n-1000">{t.fileTitle}</h2>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            onFile(e.dataTransfer.files[0]);
          }}
          className={`mt-3 rounded-lg border border-dashed p-5 ${dragging ? 'border-n-1000 bg-n-100' : 'border-n-500 bg-n-0'}`}
        >
          <label htmlFor={`${id}-file`} className="block text-sm font-semibold text-n-1000">
            {t.fileLabel}
          </label>
          <p id={`${id}-file-hint`} className="mt-1 text-sm leading-relaxed text-n-700">
            {t.fileHint}
          </p>
          <input
            id={`${id}-file`}
            type="file"
            accept=".pdf,.xlsx,.json"
            aria-describedby={`${id}-file-hint`}
            onChange={(e) => {
              onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
            className="mt-3 block w-full text-sm text-n-800 file:mr-3 file:rounded-lg file:border file:border-solid file:border-n-500 file:bg-n-0 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-n-800 hover:file:bg-n-100"
          />
        </div>
      </section>

      <form onSubmit={onSubmit} className="mt-8" noValidate>
        <h2 className="text-lg font-semibold text-n-1000">{t.codeTitle}</h2>
        <label htmlFor={`${id}-input`} className="mt-3 block text-sm font-semibold text-n-1000">
          {t.inputLabel}
        </label>
        <p id={`${id}-hint`} className="mt-1 text-sm text-n-700">
          {t.inputHint}
        </p>
        <textarea
          id={`${id}-input`}
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-describedby={`${id}-hint${problem ? ` ${id}-problem` : ''}`}
          aria-invalid={problem === 'unrecognized' || undefined}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          data-lenis-prevent
          placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
          className="mt-2 w-full rounded-lg border border-n-500 bg-n-0 px-3 py-2.5 font-mono text-sm text-n-1000 placeholder:text-n-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-n-1000"
        />
        <button
          type="submit"
          disabled={busy || text.trim() === ''}
          className="mt-3 rounded-lg bg-n-1000 px-5 py-2.5 text-sm font-semibold text-n-0 hover:bg-n-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-n-1000 disabled:cursor-not-allowed disabled:bg-n-200 disabled:text-n-600"
        >
          {busy ? t.submitting : t.submit}
        </button>
      </form>

      <div ref={resultRef} role="status" aria-live="polite" className="mt-8">
        {problem && (
          <p id={`${id}-problem`} className="rounded-lg border border-n-300 bg-n-100 p-4 text-sm text-n-1000">
            {t[problem]}
          </p>
        )}
        {outcome && <VerifyResult outcome={outcome} language={language} />}
      </div>

      <section className="mt-12 border-t border-n-300 pt-6">
        <h2 className="text-base font-semibold text-n-1000">{t.legalTitle}</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-n-800">
          {t.legal.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="mt-4 text-sm leading-relaxed text-n-700">
          {t.technical}{' '}
          <a
            href="/.well-known/utopia-signing-keys.json"
            className="font-medium text-n-800 underline underline-offset-2 hover:text-n-1000"
          >
            {t.keysLink}
          </a>
        </p>
      </section>
    </main>
  );
}
