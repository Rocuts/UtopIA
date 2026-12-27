'use client';

// ---------------------------------------------------------------------------
// Excepciones de vencimiento por cuenta (P4-b, pendiente #4 de la auditoría
// integral 2026-09-24).
//
// La clasificación corriente / no corriente es por grupo PUC (supuesto
// revelado). Aquí el usuario declara, de forma OPCIONAL, las cuentas cuyo
// vencimiento real es distinto (`2105` → no corriente). El intake las escribe
// como directiva en `rawData` al enviar; el preprocesador las aplica de forma
// determinista y el informe las revela con su monto. Sin excepciones las
// cifras son idénticas a la clasificación por grupo.
// ---------------------------------------------------------------------------

import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import type { Dictionary } from '@/lib/i18n/dictionaries';
import { MAX_VENCIMIENTOS_DECLARADOS, type Vencimiento } from '@/lib/upload/ingest-directives';

import { parseMaturityOverrideCode } from './niifIntakeValidation';
import { FIELD, LABEL, TEXT_BUTTON } from './pieces';

type Copy = Dictionary['niifIntake'];

export function MaturityOverridesEditor({
  value,
  onChange,
  t,
}: {
  value: Readonly<Record<string, Vencimiento>>;
  onChange: (next: Record<string, Vencimiento>) => void;
  t: Copy;
}) {
  const [code, setCode] = useState('');
  const [term, setTerm] = useState<Vencimiento>('no_corriente');
  const [error, setError] = useState<string | null>(null);
  const entries = Object.entries(value).sort(([a], [b]) => a.localeCompare(b));

  const add = () => {
    const parsed = parseMaturityOverrideCode(code);
    if (!parsed.ok) {
      setError(parsed.kind === 'class' ? t.maturityInvalidClass : t.maturityInvalidCode);
      return;
    }
    if (!(parsed.code in value) && entries.length >= MAX_VENCIMIENTOS_DECLARADOS) {
      setError(t.maturityMax.replace('{max}', String(MAX_VENCIMIENTOS_DECLARADOS)));
      return;
    }
    onChange({ ...value, [parsed.code]: term });
    setCode('');
    setError(null);
  };

  const remove = (codigo: string) => {
    const next = { ...value };
    delete next[codigo];
    onChange(next);
  };

  return (
    <details className="border-y border-n-200 py-3" open={entries.length > 0}>
      <summary className="cursor-pointer text-md font-medium text-n-1000">
        {t.maturityTitle}
      </summary>
      <div className="mt-3 space-y-4">
        <p className="text-sm leading-body text-n-700">{t.maturityHint}</p>

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-36">
            <label htmlFor="niif-maturity-code" className={LABEL}>
              {t.maturityCodeLabel}
            </label>
            <input
              id="niif-maturity-code"
              type="text"
              inputMode="numeric"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  add();
                }
              }}
              placeholder={t.maturityCodePlaceholder}
              aria-invalid={error !== null}
              aria-describedby={error ? 'niif-maturity-error' : undefined}
              className={FIELD}
            />
          </div>
          <div className="w-44">
            <label htmlFor="niif-maturity-term" className={LABEL}>
              {t.maturityTermLabel}
            </label>
            <select
              id="niif-maturity-term"
              value={term}
              onChange={(e) => setTerm(e.target.value as Vencimiento)}
              className={FIELD}
            >
              <option value="corriente">{t.maturityCurrent}</option>
              <option value="no_corriente">{t.maturityNonCurrent}</option>
            </select>
          </div>
          <Button variant="secondary" onClick={add}>
            {t.maturityAdd}
          </Button>
        </div>
        {error && (
          <p id="niif-maturity-error" role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}

        {entries.length === 0 ? (
          <p className="text-sm text-n-700">{t.maturityEmpty}</p>
        ) : (
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">{t.maturityCodeLabel}</th>
                <th scope="col">{t.maturityTermLabel}</th>
                <th scope="col">
                  <span className="sr-only">{t.maturityRemove}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map(([codigo, plazo]) => (
                <tr key={codigo}>
                  <th scope="row">{codigo}</th>
                  <td>{plazo === 'corriente' ? t.maturityCurrent : t.maturityNonCurrent}</td>
                  <td className="text-right">
                    <button
                      type="button"
                      onClick={() => remove(codigo)}
                      aria-label={`${t.maturityRemove} ${codigo}`}
                      className={TEXT_BUTTON}
                    >
                      {t.maturityRemove}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </details>
  );
}
