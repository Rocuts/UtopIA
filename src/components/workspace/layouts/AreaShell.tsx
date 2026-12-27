/** Marco de las pantallas de análisis: una columna de ancho legible, sin adornos. */
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type AreaAccent = 'escudo' | 'valor' | 'verdad' | 'futuro' | 'pyme';

interface AreaShellProps {
  /** Área a la que pertenece la pantalla; no cambia el aspecto. */
  areaAccent: AreaAccent;
  children: ReactNode;
  className?: string;
  /** `false` deja que la pantalla ocupe todo el ancho. */
  contained?: boolean;
}

export function AreaShell({ areaAccent, children, className, contained = true }: AreaShellProps) {
  return (
    <div data-area={areaAccent} className={cn('min-h-full w-full text-n-900', className)}>
      {contained ? (
        <div className="mx-auto max-w-[1240px] px-5 pt-8 pb-20 md:px-9">{children}</div>
      ) : (
        children
      )}
    </div>
  );
}

export default AreaShell;
