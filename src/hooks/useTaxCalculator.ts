'use client';

/**
 * useTaxCalculator — hook React sobre src/lib/tax/taxCalculator.
 *
 * Envuelve `compararRegimenes()` (SIMPLE vs Ordinario + semáforos) en un useMemo.
 * Port del archivo de referencia del handoff
 * (handoff/1-1/project/handoff/useTaxCalculator.js).
 *
 * ⚠️ `recommended` puede ser `null`: optar por el SIMPLE es IRREVOCABLE durante
 * el año gravable (Art. 909 E.T.), así que el calculador se niega a recomendar
 * régimen cuando falta un dato del usuario —el margen de utilidad, o la tarifa
 * de ICA que fija cada concejo municipal (Ley 14 de 1983, arts. 32-33) y que no
 * tiene valor nacional único—. En ese caso `ordinarioDisponible` es false y la
 * UI debe mostrar N/D con `ordinarioMotivoND` en lugar de la cifra ordinaria
 * (auditoría 2026-09, tributario-calc-11). Ver la cabecera de
 * src/lib/tax/taxCalculator.ts.
 *
 * AÑO GRAVABLE: por defecto el año en curso en Colombia. Si ese año no tiene
 * reglas verificadas (2027: Ley 2646 de 2026) `estado` es 'nd', las cifras son
 * `null` y `motivo` explica por qué; nunca se calcula con otro año en silencio.
 */

import { useMemo } from 'react';
import {
  compararRegimenes,
  type CompareResult,
  type RstGroup,
  type Semaforo,
  type TipoContribuyenteRenta,
} from '@/lib/tax/taxCalculator';
import { anioBogota } from '@/data/calendars/vigencia';
import type { AvisoVigencia } from '@/lib/normativa/reformas/ley-2646-2026';

export interface UseTaxCalculatorOptions {
  group?: RstGroup;
  /** Utilidad / ventas (fracción), dato del usuario. Sin él: N/D. */
  margin?: number;
  aportesPension?: number;
  /** Tarifa de ICA municipal como fracción de los ingresos. Sin ella: N/D. */
  icaRate?: number;
  /** Persona natural (Art. 241 E.T.) o jurídica (Art. 240 E.T.). */
  tipoContribuyente?: TipoContribuyenteRenta;
  /** Año gravable. Por defecto, el año en curso en Colombia. */
  anioGravable?: number;
}

export interface UseTaxCalculatorReturn {
  /** 'nd' ⇒ el año no tiene reglas verificadas: mostrar `motivo`, sin cifras. */
  estado: 'liquidado' | 'nd';
  anioGravable: number;
  motivo: string | null;
  avisos: readonly AvisoVigencia[];
  result: CompareResult | null;
  rst: number | null;
  ordinario: number | null;
  /** `null` cuando falta un dato verificado del usuario — ver cabecera. */
  recommended: 'RST' | 'Ordinario' | null;
  /** `false` cuando `recommended` es null: la comparación no es concluyente. */
  comparable: boolean;
  savings: number | null;
  /** Semáforo de pertenencia al SIMPLE (tope 100.000 UVT, Art. 905 E.T.). */
  semaforo: Semaforo | null;
  /** false ⇒ mostrar N/D con `ordinarioMotivoND` en lugar de `ordinario`. */
  ordinarioDisponible: boolean;
  ordinarioMotivoND: string | null;
  /** Rótulo de la tarifa de renta aplicada (Art. 241 PN / Art. 240 PJ). */
  ordinarioBaseLegal: string | null;
  advertencias: string[];
}

/**
 * @param annualSales Ventas anuales en COP.
 * @param opts        { group, margin, aportesPension, icaRate, tipoContribuyente, anioGravable }
 *
 * Ejemplo:
 *   const { rst, ordinarioDisponible, ordinarioMotivoND, semaforo } =
 *     useTaxCalculator(97_992_000, { group: 'tiendas', anioGravable: 2026 });
 *   // Sin margen ni tarifa de ICA → ordinarioDisponible === false: la UI
 *   // muestra N/D con ordinarioMotivoND y no recomienda régimen.
 *   // semaforo mide el TOPE del SIMPLE (100.000 UVT = $5.237.400.000); los
 *   // 3.500 UVT ($183.309.000) son el umbral de responsabilidad de IVA
 *   // (`result.semaforoIvaInc`), no el tope del régimen.
 */
export function useTaxCalculator(
  annualSales: number,
  opts: UseTaxCalculatorOptions = {},
): UseTaxCalculatorReturn {
  const { group, margin, aportesPension, icaRate, tipoContribuyente } = opts;
  const anioGravable = opts.anioGravable ?? anioBogota();
  return useMemo((): UseTaxCalculatorReturn => {
    const comparacion = compararRegimenes(annualSales || 0, {
      group: group ?? 'tiendas',
      margin,
      aportesPension,
      icaRate,
      tipoContribuyente,
      anioGravable,
    });
    if (comparacion.estado === 'nd') {
      return {
        estado: 'nd',
        anioGravable,
        motivo: comparacion.motivo,
        avisos: comparacion.avisos,
        result: null,
        rst: null,
        ordinario: null,
        recommended: null,
        comparable: false,
        savings: null,
        semaforo: null,
        ordinarioDisponible: false,
        ordinarioMotivoND: comparacion.motivo,
        ordinarioBaseLegal: null,
        advertencias: [],
      };
    }
    const result = comparacion.resultado;
    return {
      estado: 'liquidado',
      anioGravable,
      motivo: null,
      avisos: [],
      result,
      rst: result.rst,
      ordinario: result.ordinario,
      recommended: result.recommended,
      comparable: result.comparable,
      savings: result.savings,
      semaforo: result.semaforo,
      ordinarioDisponible: result.ordinarioDisponible,
      ordinarioMotivoND: result.ordinarioMotivoND,
      ordinarioBaseLegal: result.ordinarioBaseLegal,
      advertencias: result.advertencias,
    };
  }, [annualSales, group, margin, aportesPension, icaRate, tipoContribuyente, anioGravable]);
}

export default useTaxCalculator;
