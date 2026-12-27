import type { ReactNode } from 'react';

export interface ChartContainerProps {
  /** Nombre del gráfico; se omite si el título de la sección ya lo dice. */
  title?: string;
  height: number;
  empty?: boolean;
  emptyLabel: string;
  children: ReactNode;
}

/** Marco de un gráfico: título, lienzo de alto fijo y texto cuando no hay datos. */
export function ChartContainer({ title, height, empty = false, emptyLabel, children }: ChartContainerProps) {
  return (
    <figure className="min-w-0">
      {title && <figcaption className="mb-3 text-sm font-semibold text-n-1000">{title}</figcaption>}
      {empty ? (
        <p className="text-sm text-n-700">{emptyLabel}</p>
      ) : (
        <div style={{ height }} className="relative w-full" data-testid="chart-canvas-container">
          {children}
        </div>
      )}
    </figure>
  );
}

export default ChartContainer;
