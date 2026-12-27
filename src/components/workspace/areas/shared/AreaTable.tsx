/**
 * Tabla de las páginas de área: qué se mide, su valor y las columnas que lo
 * explican. En pantallas angostas cada fila se apila y sus celdas llevan el
 * rótulo de la columna; los `role` conservan la semántica de tabla.
 */
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface AreaTableRow {
  id: string;
  name: ReactNode;
  value: ReactNode;
  /** `ok` y `bad` tiñen el valor; la palabra ya dice el estado. */
  tone?: 'ok' | 'bad' | 'muted';
  /** Una celda por cada columna extra; `null` si no aplica. */
  cells: ReactNode[];
  total?: boolean;
  testId?: string;
}

interface AreaTableProps {
  caption: string;
  /** Rótulos: nombre, valor y columnas extra, en orden. */
  columns: [name: string, value: string, ...extra: string[]];
  rows: AreaTableRow[];
}

const TONE = { ok: 'text-success', bad: 'text-danger', muted: 'font-normal! text-n-600' } as const;

export function AreaTable({ caption, columns, rows }: AreaTableProps) {
  const [name, value, ...rest] = columns;
  // Una columna sin nada que decir en ninguna fila no se dibuja.
  const extra = rest
    .map((label, index) => ({ label, index }))
    .filter(({ index }) => rows.some((row) => row.cells[index] != null));
  return (
    <table role="table" className="tabla max-md:block">
      <caption className="sr-only">{caption}</caption>
      <thead role="rowgroup" className="max-md:sr-only">
        <tr role="row">
          <th role="columnheader" scope="col" className="md:w-[30%]">{name}</th>
          <th role="columnheader" scope="col" className="cifra">{value}</th>
          {extra.map(({ label }) => (
            <th role="columnheader" key={label} scope="col" className="md:pl-8!">{label}</th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="max-md:block">
        {rows.map((row) => (
          <tr
            role="row"
            key={row.id}
            data-testid={row.testId}
            className={cn(
              'max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:border-b max-md:border-n-200 max-md:py-2.5',
              row.total && 'total',
            )}
          >
            <th role="rowheader" scope="row" className="max-md:border-0! max-md:py-0!">
              {row.name}
            </th>
            <td
              role="cell"
              className={cn(
                'cifra max-md:border-0! max-md:py-0! max-md:pr-0!',
                row.tone !== 'muted' && 'font-semibold text-n-1000',
                row.tone && TONE[row.tone],
              )}
            >
              {row.value}
            </td>
            {extra.map(({ label, index }) => (
              <td
                role="cell"
                key={label}
                className={cn(
                  'font-normal! text-n-700! max-md:col-span-2 max-md:border-0! max-md:pt-1! max-md:pr-0! max-md:pb-0! md:pl-8!',
                  row.cells[index] == null && 'max-md:hidden',
                )}
              >
                {row.cells[index] != null && (
                  <>
                    <span className="md:hidden">{label}: </span>
                    {row.cells[index]}
                  </>
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
