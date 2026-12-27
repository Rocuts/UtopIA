'use client';

import { useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';

import { AUDIT_REUSE_COPY, auditReuseNotice } from '@/lib/reports/audit-result-notice';

/**
 * Aviso de que las Partes IV/V en pantalla ya estaban emitidas, con la acción
 * de regenerarlas. `onRegenerate` devuelve el detalle del error, o null.
 */
export function AuditReuseNotice({
  auditReport,
  qualityReport,
  language,
  onRegenerate,
}: {
  auditReport: unknown;
  qualityReport: unknown;
  language: 'es' | 'en';
  onRegenerate?: () => Promise<string | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copy = AUDIT_REUSE_COPY[language];
  const notice = auditReuseNotice(auditReport, qualityReport, language);
  if (!notice && !error) return null;

  const regenerate = async () => {
    if (!onRegenerate || busy) return;
    setBusy(true);
    setError(null);
    try {
      setError(await onRegenerate());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-6 mt-1 flex flex-wrap items-center gap-2 text-xs text-n-800 no-print" data-audit-reused="true">
      {notice && <span>{notice}</span>}
      {notice && onRegenerate && (
        <button
          type="button"
          onClick={() => void regenerate()}
          disabled={busy}
          title={copy.hint}
          className="flex items-center gap-1.5 px-2 py-1 rounded border border-n-200 text-n-700 font-medium hover:bg-n-50 hover:text-n-1000 transition-colors disabled:text-n-600 disabled:cursor-not-allowed"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
          {busy ? copy.regenerating : copy.regenerate}
        </button>
      )}
      {error && <span role="alert" className="text-danger">{copy.failed.replace('{detail}', error)}</span>}
    </div>
  );
}
