'use client';

// Versión HTML del informe (15 páginas A4, spec v10.1).
//
// El iframe va con `sandbox="allow-same-origin"` y SIN `allow-scripts`: el
// documento es estático por contrato (§10) y así un texto malformado no puede
// ejecutar nada.

import { useCallback, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';

interface ChecklistFailure {
  rule: string;
  detail: string;
  severity: 'block' | 'warn';
}

interface HtmlReportViewerProps {
  /** HTML5 auto-contenido emitido por el agente Editor Jefe HTML. */
  html: string;
  /** NIT de la empresa — usado como sufijo del filename del download. */
  nit: string;
  /** Periodo fiscal — usado como sufijo del filename. */
  fiscalPeriod: string;
  /** Failures del linter post-emisión (§11 spec). Vacío si el HTML pasó todo. */
  checklistFailures: ChecklistFailure[];
  /**
   * `false` cuando el gate del Editor Jefe encontró un fallo BLOQUEANTE — una
   * cifra vinculante que no aparece literal en el HTML, un desliz de escala
   * ×100, o un cuadre de columna que no da.
   *
   * El HTML llega estampado como BORRADOR, pero eso no basta: la descarga
   * produce un archivo que sale de la aplicación y se reenvía por correo. Un
   * informe con una cifra que no corresponde al balance no puede descargarse
   * con un clic como si fuera firmable. Auditoría 2026-08.
   */
  emittable?: boolean;
  /** es | en — controla labels. Default 'es'. */
  language: 'es' | 'en';
  /** Cierra el viewer y vuelve al ReportViewer del Markdown. */
  onClose: () => void;
}

export function HtmlReportViewer({
  html,
  nit,
  fiscalPeriod,
  checklistFailures,
  emittable = true,
  language,
  onClose,
}: HtmlReportViewerProps) {
  // Override explícito del contador: puede descargar un BORRADOR, pero tiene
  // que decir que sabe lo que está descargando.
  const [downloadOverride, setDownloadOverride] = useState(false);
  // Filename estable para el download — convierte caracteres no-ASCII / espacios
  // a guion-bajo para evitar errores en sistemas Windows / Linux antiguos.
  const filename = useMemo(() => {
    const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, '_');
    return `reporte-${safe(nit)}-${safe(fiscalPeriod)}.html`;
  }, [nit, fiscalPeriod]);

  const blockingFailures = checklistFailures.filter((f) => f.severity === 'block');
  const downloadBlocked = !emittable && !downloadOverride;
  const warnFailures = checklistFailures.filter((f) => f.severity === 'warn');

  const handleDownload = useCallback(() => {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [html, filename]);

  const es = language === 'es';
  const title = es ? 'Versión HTML del informe' : 'HTML version of the report';

  return (
    <div className="flex h-full w-full flex-col bg-n-0">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-n-200 px-5 py-3 md:px-9">
        <h1 className="font-heading mr-auto text-xl text-n-1000">{title}</h1>
        <Button variant="ghost" onClick={onClose}>
          {es ? 'Volver al informe' : 'Back to the report'}
        </Button>
        <Button
          onClick={handleDownload}
          disabled={downloadBlocked}
          aria-describedby={!emittable ? 'html-no-emitible' : undefined}
        >
          {es ? 'Descargar HTML' : 'Download HTML'}
        </Button>
      </header>

      {!emittable && (
        <div
          role="alert"
          id="html-no-emitible"
          className="shrink-0 border-b border-n-200 bg-notice px-5 py-3 text-sm text-n-1000 md:px-9"
        >
          <p className="font-medium">
            {es
              ? 'Este informe no pasó la validación de cifras'
              : 'This report failed figure validation'}
          </p>
          <p className="mt-1 max-w-[80ch] leading-body">
            {es
              ? 'Al menos una cifra del HTML no corresponde al balance de origen. El documento está estampado como BORRADOR. Corrija el origen y regenérelo antes de firmarlo.'
              : 'At least one figure in the HTML does not match the source trial balance. The document is stamped as DRAFT. Fix the source and regenerate before signing it.'}
          </p>
          <label className="mt-1 inline-flex min-h-10 cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={downloadOverride}
              onChange={(e) => setDownloadOverride(e.target.checked)}
              className="size-4 shrink-0"
            />
            {es
              ? 'Entiendo que es un borrador y quiero descargarlo igualmente'
              : 'I understand this is a draft and want to download it anyway'}
          </label>
        </div>
      )}

      {checklistFailures.length > 0 && (
        <details
          open={blockingFailures.length > 0}
          className="shrink-0 border-b border-n-200 px-5 py-2 text-sm md:px-9"
        >
          <summary className="min-h-8 cursor-pointer content-center font-medium text-n-1000">
            {es ? 'Revisión del documento' : 'Document review'}
            {': '}
            {summarize(blockingFailures.length, warnFailures.length, language)}
          </summary>
          <ul data-lenis-prevent className="mt-1 max-h-48 overflow-y-auto border-t border-n-200">
            {[...blockingFailures, ...warnFailures].map((f, i) => (
              <li key={i} className="border-b border-n-200 py-2 text-n-1000 last:border-b-0">
                <span className={f.severity === 'block' ? 'font-medium text-danger' : 'text-n-700'}>
                  {f.severity === 'block'
                    ? es ? 'Impide emitirlo: ' : 'Blocks issuance: '
                    : es ? 'Aviso: ' : 'Warning: '}
                </span>
                {f.detail} <span className="font-code text-xs text-n-600">{f.rule}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <iframe
        srcDoc={html}
        sandbox="allow-same-origin"
        title={title}
        className="w-full flex-1 border-0 bg-n-0"
      />
    </div>
  );
}

function summarize(blocking: number, warnings: number, language: 'es' | 'en'): string {
  const es = language === 'es';
  const parts = [];
  if (blocking > 0) {
    parts.push(
      es
        ? `${blocking} ${blocking === 1 ? 'fallo impide' : 'fallos impiden'} emitirlo`
        : `${blocking} ${blocking === 1 ? 'issue blocks' : 'issues block'} issuance`,
    );
  }
  if (warnings > 0) {
    parts.push(
      es
        ? `${warnings} ${warnings === 1 ? 'aviso' : 'avisos'}`
        : `${warnings} ${warnings === 1 ? 'warning' : 'warnings'}`,
    );
  }
  return parts.join(es ? ' y ' : ' and ');
}
