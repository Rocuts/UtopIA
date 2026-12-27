'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/Button';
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
    <div className="no-print text-xs text-n-700" data-audit-reused="true">
      {notice && <p>{notice}</p>}
      {notice && onRegenerate && (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Button variant="secondary" size="sm" loading={busy} onClick={() => void regenerate()}>
            {busy ? copy.regenerating : copy.regenerate}
          </Button>
          <span>{copy.hint}</span>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-danger">
          {copy.failed.replace('{detail}', error)}
        </p>
      )}
    </div>
  );
}
