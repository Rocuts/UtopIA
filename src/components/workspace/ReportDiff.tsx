'use client';

// Compara el informe anterior con el que salió después de aplicar ajustes:
// Antes, Cambios y Después. Las líneas que mencionan una cuenta ajustada se
// señalan.
//
// El diff usa una matriz LCS en memoria: para informes de unas 5.000 líneas
// serían unos 25 millones de celdas; si llegan a existir, hay que pasar a Myers.

import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';
import { diffMarkdown, type DiffSegment } from '@/lib/diff/markdown-diff';
import { ReportMarkdown } from './ReportMarkdown';

type DiffTab = 'before' | 'changes' | 'after';

interface ReportDiffProps {
  before: string;
  after: string;
  /** PUC codes que fueron tocados via adjustments — para destacar lineas que los mencionan. */
  affectedAccounts?: string[];
  language: 'es' | 'en';
  className?: string;
}

const LABELS = {
  es: {
    compare: 'Comparación de versiones del informe',
    before: 'Antes',
    changes: 'Cambios',
    after: 'Después',
    stats: (a: number, r: number, u: number) =>
      `${a} líneas agregadas, ${r} eliminadas y ${u} sin cambios.`,
    added: 'Agregada',
    removed: 'Eliminada',
    affected: 'Cuenta ajustada',
    noChanges: 'Las dos versiones son iguales.',
    empty: 'Esta versión no tiene texto.',
  },
  en: {
    compare: 'Report version comparison',
    before: 'Before',
    changes: 'Changes',
    after: 'After',
    stats: (a: number, r: number, u: number) =>
      `${a} lines added, ${r} removed and ${u} unchanged.`,
    added: 'Added',
    removed: 'Removed',
    affected: 'Adjusted account',
    noChanges: 'Both versions are the same.',
    empty: 'This version has no text.',
  },
} as const;

/**
 * Construye un set normalizado de codigos PUC afectados para lookup O(1).
 * Normaliza removiendo separadores comunes (puntos, guiones, espacios).
 */
function normalizeCode(code: string): string {
  return String(code ?? '').replace(/[.\-\s]/g, '');
}

/**
 * Determina si una linea menciona alguna de las cuentas afectadas. Busca
 * cada codigo como token (numero seguido por borde no-digito o EOL).
 *
 * Optimizacion: usa una sola RegExp pre-compilada (alternation) cuando hay
 * cuentas afectadas. Si no las hay, retorna false sin trabajo.
 */
function makeAffectedMatcher(
  affectedAccounts: string[] | undefined,
): (line: string) => boolean {
  if (!affectedAccounts || affectedAccounts.length === 0) {
    return () => false;
  }
  const codes = Array.from(
    new Set(
      affectedAccounts
        .map(normalizeCode)
        .filter((c) => c.length > 0 && /^\d+$/.test(c)),
    ),
  );
  if (codes.length === 0) return () => false;
  // Borde no-digito o BOF/EOF a ambos lados, para evitar match en sub-cadenas
  // (ej: '1110' no debe matchear '11105').
  const pattern = new RegExp(`(?:^|\\D)(?:${codes.join('|')})(?:\\D|$)`);
  return (line: string) => pattern.test(line);
}

function DiffLine({
  segment: { type, content },
  affectedLabel,
  typeLabel,
}: {
  segment: DiffSegment;
  /** Presente sólo si la línea menciona una cuenta ajustada. */
  affectedLabel?: string;
  typeLabel?: string;
}) {
  return (
    <li
      className={cn(
        'flex items-start gap-3 px-5 py-1 text-sm leading-body text-n-700',
        type === 'added' && 'bg-success/10 text-n-1000',
        type === 'removed' && 'bg-danger/10 text-n-1000',
      )}
    >
      <span aria-hidden="true" className="w-3 shrink-0 select-none tabular-nums">
        {type === 'added' ? '+' : type === 'removed' ? '-' : ''}
      </span>
      {typeLabel && <span className="sr-only">{typeLabel}: </span>}
      <span
        className={cn(
          'min-w-0 flex-1 whitespace-pre-wrap break-words',
          type === 'removed' && 'line-through',
        )}
      >
        {content || ' '}
      </span>
      {affectedLabel && (
        <Badge variant="outline" className="shrink-0 bg-n-0">
          {affectedLabel}
        </Badge>
      )}
    </li>
  );
}

export function ReportDiff({
  before,
  after,
  affectedAccounts,
  language,
  className,
}: ReportDiffProps) {
  const [activeTab, setActiveTab] = useState<DiffTab>('changes');
  const tabId = useId();
  const labels = LABELS[language];

  // Diff calculado una sola vez por par (before, after). Si el componente
  // se re-monta con los mismos textos, el memo cachea.
  const diff = useMemo(() => diffMarkdown(before, after), [before, after]);

  const isAffected = useMemo(
    () => makeAffectedMatcher(affectedAccounts),
    [affectedAccounts],
  );

  const hasChanges = diff.stats.added > 0 || diff.stats.removed > 0;

  const panels: Record<DiffTab, ReactNode> = {
    before: <Version text={before} empty={labels.empty} />,
    changes: hasChanges ? (
      <>
        <p className="sticky top-0 z-10 border-b border-n-200 bg-n-0 px-5 py-2 text-sm text-n-700">
          {labels.stats(diff.stats.added, diff.stats.removed, diff.stats.unchanged)}
        </p>
        <ul className="py-2">
          {diff.segments.map((seg, idx) => (
            <DiffLine
              key={idx}
              segment={seg}
              affectedLabel={isAffected(seg.content) ? labels.affected : undefined}
              typeLabel={seg.type === 'unchanged' ? undefined : labels[seg.type]}
            />
          ))}
        </ul>
      </>
    ) : (
      <p className="px-5 py-6 text-sm text-n-700">{labels.noChanges}</p>
    ),
    after: <Version text={after} empty={labels.empty} />,
  };
  const ids = Object.keys(panels) as DiffTab[];

  const moveTab = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = ids[(ids.indexOf(activeTab) + step + ids.length) % ids.length];
    setActiveTab(next);
    document.getElementById(`${tabId}-tab-${next}`)?.focus();
  };

  return (
    <div className={cn('border border-n-200 bg-n-0', className)}>
      <div
        role="tablist"
        aria-label={labels.compare}
        onKeyDown={moveTab}
        className="flex gap-5 border-b border-n-200 px-5"
      >
        {ids.map((id) => {
          const selected = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`${tabId}-tab-${id}`}
              aria-selected={selected}
              aria-controls={`${tabId}-panel-${id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(id)}
              className={cn(
                '-mb-px h-10 border-b-2 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gold-500',
                selected
                  ? 'border-gold-500 font-medium text-n-1000'
                  : 'border-transparent text-n-700 hover:text-n-1000',
              )}
            >
              {labels[id]}
            </button>
          );
        })}
      </div>

      {ids.map((id) => (
        <div
          key={id}
          role="tabpanel"
          id={`${tabId}-panel-${id}`}
          aria-labelledby={`${tabId}-tab-${id}`}
          hidden={activeTab !== id}
          tabIndex={0}
          data-lenis-prevent
          className="styled-scrollbar max-h-[600px] overflow-y-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gold-500"
        >
          {panels[id]}
        </div>
      ))}
    </div>
  );
}

function Version({ text, empty }: { text: string; empty: string }) {
  return (
    <div className="px-5 py-4">
      {text.trim() ? (
        <ReportMarkdown>{text}</ReportMarkdown>
      ) : (
        <p className="text-sm text-n-700">{empty}</p>
      )}
    </div>
  );
}
