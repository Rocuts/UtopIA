'use client';

/**
 * Calculadoras de nómina del dueño: una pantalla a la vez, con pestañas de
 * texto. El módulo NO está montado en ninguna ruta (ver la cabecera de
 * data/calc.ts): la nómina de producción es src/lib/payroll.
 */
import { useState, type ComponentType } from 'react';
import { cn } from '@/lib/utils';
import { Cifras2026 } from './Cifras2026';
import { LiquidarContrato } from './LiquidarContrato';
import { LiquidarMes } from './LiquidarMes';
import { MiEquipoNomina } from './MiEquipoNomina';
import { Prestaciones } from './Prestaciones';

export type PymeView = 'equipo' | 'pagos' | 'prestaciones' | 'liquidarContrato' | 'fechas';

const VISTAS: { vista: PymeView; texto: string; Pantalla: ComponentType }[] = [
  { vista: 'equipo', texto: 'Costo', Pantalla: MiEquipoNomina },
  { vista: 'pagos', texto: 'Pago del mes', Pantalla: LiquidarMes },
  { vista: 'prestaciones', texto: 'Prestaciones', Pantalla: Prestaciones },
  { vista: 'liquidarContrato', texto: 'Liquidación', Pantalla: LiquidarContrato },
  { vista: 'fechas', texto: 'Cifras del año', Pantalla: Cifras2026 },
];

export function PymeShell() {
  const [vista, setVista] = useState<PymeView>('equipo');
  const { Pantalla } = VISTAS.find((v) => v.vista === vista) ?? VISTAS[0];
  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-20 pt-5">
      <nav aria-label="Calculadoras de nómina" className="mb-8 flex flex-wrap gap-x-6 border-b border-n-200">
        {VISTAS.map((v) => (
          <button
            key={v.vista}
            type="button"
            aria-current={v.vista === vista ? 'page' : undefined}
            onClick={() => setVista(v.vista)}
            className={cn(
              '-mb-px min-h-11 border-b-2 text-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500',
              v.vista === vista
                ? 'border-n-900 font-semibold text-n-1000'
                : 'border-transparent text-n-700 hover:text-n-1000',
            )}
          >
            {v.texto}
          </button>
        ))}
      </nav>
      <Pantalla />
    </div>
  );
}
