'use client';

import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, CircleSlash, HelpCircle, XCircle } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import type { SignedReportDeclaration } from '@/lib/reports/signed-declaration';
import { verificarTexts } from './texts';
import { buildVerifyRequest } from './verify-request';

type ResultKind = 'valid' | 'invalid' | 'unsigned' | 'unknown_key';

export type VerifyOutcome =
  | { kind: 'valid'; document: SignedReportDeclaration; keyStatus: string }
  | { kind: Exclude<ResultKind, 'valid'> };

type Problem = 'unrecognized' | 'fileTooLarge' | 'rateLimited' | 'unavailable';

const MAX_FILE_BYTES = 16_384;

const RESULT_STYLE: Record<ResultKind, { icon: typeof CheckCircle2; border: string; iconColor: string }> = {
  valid: { icon: CheckCircle2, border: 'border-l-success', iconColor: 'text-success' },
  invalid: { icon: XCircle, border: 'border-l-danger', iconColor: 'text-danger' },
  unsigned: { icon: CircleSlash, border: 'border-l-n-500', iconColor: 'text-n-700' },
  unknown_key: { icon: HelpCircle, border: 'border-l-warning', iconColor: 'text-n-700' },
};

async function verify(text: string): Promise<VerifyOutcome | Problem> {
  const body = buildVerifyRequest(text);
  if (!body) return 'unrecognized';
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
      document?: SignedReportDeclaration;
      keyStatus?: string;
    };
    if (data.result !== 'valid') return { kind: data.result };
    if (!data.document) return 'unavailable';
    return { kind: 'valid', document: data.document, keyStatus: data.keyStatus ?? 'active' };
  } catch {
    return 'unavailable';
  }
}

function downloadJson(document_: SignedReportDeclaration) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(document_, null, 2)], { type: 'application/json' }),
  );
  const link = window.document.createElement('a');
  link.href = url;
  link.download = `verificacion-${document_.declaration.reportId}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export function VerifyResult({ outcome, language }: { outcome: VerifyOutcome; language: 'es' | 'en' }) {
  const t = verificarTexts[language];
  const style = RESULT_STYLE[outcome.kind];
  const Icon = style.icon;
  const text = t.results[outcome.kind];

  return (
    <section className={`rounded-xl border border-n-300 border-l-4 ${style.border} bg-n-0 p-5`}>
      <h2 className="flex items-center gap-2.5 text-lg font-semibold text-n-1000">
        <Icon aria-hidden="true" className={`h-5 w-5 shrink-0 ${style.iconColor}`} />
        {text.title}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-n-800">{text.body}</p>

      {outcome.kind === 'valid' && (
        <ValidDetail document={outcome.document} keyStatus={outcome.keyStatus} language={language} />
      )}
    </section>
  );
}

function ValidDetail({
  document,
  keyStatus,
  language,
}: {
  document: SignedReportDeclaration;
  keyStatus: string;
  language: 'es' | 'en';
}) {
  const t = verificarTexts[language];
  const d = document.declaration;
  const issued = new Intl.DateTimeFormat(language === 'es' ? 'es-CO' : 'en-US', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'America/Bogota',
  }).format(new Date(d.issuedAt));
  const rows: Array<[string, string, boolean]> = [
    [t.fields.status, t.statuses[d.status], false],
    [t.fields.period, d.period ?? t.noPeriod, false],
    [t.fields.issuedAt, `${issued} (${t.issuedNote})`, false],
    [t.fields.reportId, d.reportId, true],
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
          {t.draft}
        </p>
      )}

      <div className="mt-4 rounded-lg border border-n-300 bg-n-100 p-4">
        <h3 className="text-sm font-semibold text-n-1000">{t.compareTitle}</h3>
        <p className="mt-1 text-sm leading-relaxed text-n-800">{t.compareBody}</p>
        <p className="mt-3 text-xs font-medium text-n-700">{t.fields.reportHash}</p>
        <p className="mt-0.5 break-all font-mono text-sm text-n-1000">{d.reportHash}</p>
      </div>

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
  // Una respuesta lenta no debe pisar la de una consulta posterior.
  const latest = useRef(0);

  async function run(value: string) {
    const turn = ++latest.current;
    setBusy(true);
    setProblem(null);
    setOutcome(null);
    const result = await verify(value);
    if (turn !== latest.current) return;
    setBusy(false);
    if (typeof result === 'string') setProblem(result);
    else setOutcome(result);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!busy) void run(text);
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      latest.current++;
      setBusy(false);
      setOutcome(null);
      setProblem('fileTooLarge');
      return;
    }
    const content = await file.text();
    setText(content);
    void run(content);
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

      <form onSubmit={onSubmit} className="mt-8" noValidate>
        <label htmlFor={`${id}-input`} className="block text-sm font-semibold text-n-1000">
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

        <label htmlFor={`${id}-file`} className="mt-6 block text-sm font-semibold text-n-1000">
          {t.fileLabel}
        </label>
        <input
          id={`${id}-file`}
          type="file"
          accept="application/json,.json"
          onChange={onFile}
          className="mt-2 block w-full text-sm text-n-800 file:mr-3 file:rounded-lg file:border file:border-solid file:border-n-500 file:bg-n-0 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-n-800 hover:file:bg-n-100"
        />
      </form>

      <div role="status" aria-live="polite" className="mt-8">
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
