'use client';

/**
 * Proyectos evaluados que la persona guardó en este navegador. Se escriben en
 * Factibilidad y se leen también en Proyecciones.
 */
import { useMemo } from 'react';
import { updateLocalStorageItem, useLocalStorageItem } from '@/hooks/useLocalStorageItem';
import { formatCop, formatPct, type FormatLanguage } from '@/lib/charts/format';
import { cn } from '@/lib/utils';

const KEY = 'futuro_factibilidad_scenarios_v1';
const MAX = 20;

export interface SavedProject {
  id: string;
  label: string;
  savedAt: string;
  investment: number;
  /** Tasa de descuento declarada (fracción). null = no declarada. */
  discountRate: number | null;
  taxRate: number;
  cashflows: number[];
  /** null sin tasa declarada (N/D). */
  npv: number | null;
  irr: number | null;
  payback: number | null;
  /** null sin tasa declarada (N/D). */
  pi: number | null;
}

function parse(raw: string | null): SavedProject[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? (list as SavedProject[]) : [];
  } catch {
    return [];
  }
}

export function saveProject(project: SavedProject): void {
  updateLocalStorageItem(KEY, (prev) => JSON.stringify([project, ...parse(prev)].slice(0, MAX)));
}

export function useSavedProjects(): SavedProject[] {
  const raw = useLocalStorageItem(KEY);
  return useMemo(() => parse(raw), [raw]);
}

export function SavedProjectsTable({
  projects,
  language,
}: {
  projects: SavedProject[];
  language: FormatLanguage;
}) {
  const es = language === 'es';
  const nd = es ? 'N/D' : 'N/A';
  const date = new Intl.DateTimeFormat(es ? 'es-CO' : 'en-US', { dateStyle: 'medium' });
  const day = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? nd : date.format(d);
  };
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={es ? 'Proyectos guardados' : 'Saved projects'}>
      <table className="tabla min-w-[36rem]">
        <thead>
          <tr>
            <th scope="col">{es ? 'Proyecto' : 'Project'}</th>
            <th scope="col">{es ? 'Guardado' : 'Saved'}</th>
            <th scope="col" className="cifra">{es ? 'Inversión' : 'Investment'}</th>
            <th scope="col" className="cifra">{es ? 'VPN' : 'NPV'}</th>
            <th scope="col" className="cifra">{es ? 'TIR' : 'IRR'}</th>
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => (
            <tr key={p.id}>
              <th scope="row">{p.label}</th>
              <td className="whitespace-nowrap text-n-700">{day(p.savedAt)}</td>
              <td className="cifra">{p.investment == null ? nd : formatCop(p.investment, language)}</td>
              <td className={cn('cifra font-semibold', p.npv != null && p.npv < 0 ? 'text-danger' : 'text-n-1000')}>
                {p.npv == null ? nd : formatCop(p.npv, language)}
              </td>
              <td className="cifra">{p.irr == null ? nd : formatPct(p.irr, 2, language)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
