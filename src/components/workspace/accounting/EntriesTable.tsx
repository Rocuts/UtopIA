'use client';

import { useLanguage } from '@/context/LanguageContext';
import { formatPesos } from '@/lib/format/cop';
import { displayEntryStatus, type EntryStatus } from './entry-status';
import { formatDay } from './periods';
import { EntryStatusBadge, TableScroll } from './ui';

export interface EntryRow {
  id: string;
  entryNumber: number;
  entryDate: string;
  description: string;
  status: EntryStatus;
  /** Asiento de reverso que anula este original (contab-nomina-01). */
  reversedByEntryId?: string | null;
  totalDebit: string;
  totalCredit: string;
}

/** Asientos en tabla: los últimos en la portada y el listado completo. */
export function EntriesTable({ entries }: { entries: EntryRow[] }) {
  const { t, language } = useLanguage();
  const ac = t.accounting;
  return (
    <TableScroll>
      <table className="tabla min-w-[44rem]">
        <thead>
          <tr>
            <th scope="col" className="w-16">{ac.number}</th>
            <th scope="col" className="w-28">{ac.date}</th>
            <th scope="col">{ac.description}</th>
            <th scope="col" className="w-36">{ac.statusLabel}</th>
            <th scope="col" className="cifra w-40">{ac.debit}</th>
            <th scope="col" className="cifra w-40">{ac.credit}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id}>
              <td className="text-n-700">{e.entryNumber}</td>
              <td className="whitespace-nowrap">{formatDay(e.entryDate, language)}</td>
              <th scope="row">{e.description}</th>
              <td>
                <EntryStatusBadge status={displayEntryStatus({ status: e.status, reversedByEntryId: e.reversedByEntryId })} />
              </td>
              <td className="cifra">{formatPesos(e.totalDebit)}</td>
              <td className="cifra">{formatPesos(e.totalCredit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

/** Página del listado (`GET /api/accounting/journal`), más reciente primero. */
export async function fetchEntries(
  params: Record<string, string>,
  signal?: AbortSignal,
): Promise<EntryRow[]> {
  const res = await fetch(`/api/accounting/journal?${new URLSearchParams(params)}`, {
    cache: 'no-store',
    signal,
  });
  if (!res.ok) throw new Error('entries_failed');
  const json = (await res.json()) as { entries?: EntryRow[] } | EntryRow[];
  return Array.isArray(json) ? json : (json.entries ?? []);
}
