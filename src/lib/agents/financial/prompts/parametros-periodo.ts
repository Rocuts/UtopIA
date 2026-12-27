// ---------------------------------------------------------------------------
// Parámetros legales del AÑO GRAVABLE que analiza un informe
// ---------------------------------------------------------------------------
// Las cifras en pesos de un prompt o validador corresponden al periodo del
// informe, no a la fecha en que se produce: un informe de 2026 emitido en 2027
// conserva la UVT 2026. Sin resolución oficial la UVT del periodo es N/D: no se
// sustituye por la de otro año ni por la de un proyecto.
//
// Para 2026 los textos son los que los prompts ya traían (prefijo cacheable);
// para otro año `bloqueParametrosPeriodo` declara qué cifras prevalecen.
// ---------------------------------------------------------------------------

import { anioBogota } from '@/data/calendars/vigencia';
import { parametroAnual, type ClaveParametroAnual } from '@/lib/normativa/parametros-anuales';
import { bloqueTransicion2027 } from '@/lib/normativa/reformas/transicion-2027.fragment';
import { aproximarValorAbsolutoUvt } from '@/lib/tools/sanction-calculator';

/** Año con el que están redactados los textos estables de los prompts. */
export const ANIO_MARCO_PROMPTS = 2026;

const SANCION_MINIMA_UVT = 10; // Art. 639 E.T.

/** Año gravable contenido en una etiqueta de periodo (`2026`, `2026-12`, `202612`, `Q1 2027`), o null. */
export function anioDePeriodo(periodo: string | null | undefined): number | null {
  const m =
    /(?:^|\D)((?:19|20)\d{2})(?!\d)/.exec(periodo ?? '') ??
    /(?:^|\D)((?:19|20)\d{2})(?:0[1-9]|1[0-2])(?:[0-3]\d)?(?!\d)/.exec(periodo ?? '');
  return m ? Number(m[1]) : null;
}

export interface ParametrosPeriodo {
  anio: number;
  /** El periodo no traía un año: se asumió el año en curso en Colombia. */
  supuesto: boolean;
  /** UVT oficial del año; null = N/D. */
  uvt: number | null;
  smmlv: number | null;
  /** `$52.374 COP` o `N/D (…)`. */
  uvtCop: string;
  smmlvCop: string;
  normaUvt: string | null;
  normaSmmlv: string | null;
  /** Conversión a pesos: `$5.237.400` o `N/D en pesos (…)`. */
  pesos(cantidadUvt: number): string;
  /**
   * Sanción mínima con la UVT del año (Arts. 639 y 868 E.T.); null = N/D. Sólo
   * es la aplicable si la sanción se liquida en ese mismo año.
   */
  sancionMinima: number | null;
}

const fmt = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

function oficial(clave: ClaveParametroAnual, anio: number): { valor: number; norma: string } | null {
  const p = parametroAnual(clave, anio);
  return p?.estado === 'expedido' ? { valor: p.valorCop, norma: p.norma } : null;
}

/** Parámetros del año gravable indicado por `periodo` (o el año en curso si no trae año). */
export function parametrosDePeriodo(
  periodo: string | number | null | undefined,
  ahora: Date = new Date(),
): ParametrosPeriodo {
  const declarado = typeof periodo === 'number' ? periodo : anioDePeriodo(periodo);
  const anio = declarado ?? anioBogota(ahora);
  const uvt = oficial('UVT', anio);
  const smmlv = oficial('SMMLV', anio);
  return {
    anio,
    supuesto: declarado === null,
    uvt: uvt?.valor ?? null,
    smmlv: smmlv?.valor ?? null,
    uvtCop: uvt ? `$${fmt(uvt.valor)} COP` : 'N/D (sin resolución oficial registrada)',
    smmlvCop: smmlv ? `$${fmt(smmlv.valor)} COP` : 'N/D (sin decreto registrado)',
    normaUvt: uvt?.norma ?? null,
    normaSmmlv: smmlv?.norma ?? null,
    pesos: (cantidadUvt) =>
      uvt ? `$${fmt(cantidadUvt * uvt.valor)}` : `N/D en pesos (UVT ${anio} sin resolución oficial registrada)`,
    sancionMinima: uvt ? aproximarValorAbsolutoUvt(SANCION_MINIMA_UVT * uvt.valor) : null,
  };
}

/**
 * Bloque que acompaña a los textos redactados para 2026 cuando el informe es de
 * otro año. Cadena vacía para 2026. `transicion` agrega las reglas de la Ley
 * 2646 de 2026 desde 2027, para prompts que no las traen ya en su contexto.
 * `sinNormas` omite la norma de cada cifra: el Agente Fiscal bloquea toda cita
 * fuera de su catálogo, y las resoluciones y decretos de 2027 no están en él.
 */
export function bloqueParametrosPeriodo(
  p: ParametrosPeriodo,
  lang: 'es' | 'en',
  opts: { transicion?: boolean; sinNormas?: boolean } = {},
): string {
  if (p.anio === ANIO_MARCO_PROMPTS) return '';
  const marco = parametrosDePeriodo(ANIO_MARCO_PROMPTS);
  const norma = (n: string | null) => (opts.sinNormas || !n ? '' : ` (${n})`);
  const transicion = opts.transicion && p.anio >= 2027 ? `\n${bloqueTransicion2027(lang)}` : '';
  if (lang === 'en') {
    return `<parametros_del_periodo>
The analysis covers tax year ${p.anio}${p.supuesto ? ' (assumed: the reported period carries no year; state this assumption)' : ''}. These figures prevail over any figure labelled ${marco.anio} in this prompt.
- UVT ${p.anio}: ${p.uvt === null ? 'N/D (no official resolution on record). Express UVT thresholds in UVT and leave every conversion to pesos as N/D' : `${p.uvtCop}${norma(p.normaUvt)}`}.
- Minimum monthly wage ${p.anio}: ${p.smmlv === null ? 'N/D (no decree on record)' : `${p.smmlvCop}${norma(p.normaSmmlv)}`}.
- NEVER present the ${marco.anio} UVT (${marco.uvtCop}) or minimum wage as the ${p.anio} figure.
- Minimum penalty: 10 UVT of the year in which the penalty is assessed (Arts. 639 and 868 E.T.).${transicion}
</parametros_del_periodo>`;
  }
  return `<parametros_del_periodo>
El análisis corresponde al año gravable ${p.anio}${p.supuesto ? ' (supuesto: el periodo reportado no trae año; decláralo)' : ''}. Estas cifras prevalecen sobre cualquier cifra rotulada ${marco.anio} en este prompt.
- UVT ${p.anio}: ${p.uvt === null ? 'N/D (sin resolución oficial registrada). Expresa los umbrales en UVT y deja en N/D toda conversión a pesos' : `${p.uvtCop}${norma(p.normaUvt)}`}.
- SMMLV ${p.anio}: ${p.smmlv === null ? 'N/D (sin decreto registrado)' : `${p.smmlvCop}${norma(p.normaSmmlv)}`}.
- NEVER presentes la UVT ${marco.anio} (${marco.uvtCop}) ni el SMMLV ${marco.anio} como cifra de ${p.anio}.
- Sanción mínima: 10 UVT del año en que se liquide la sanción (Arts. 639 y 868 E.T.).${transicion}
</parametros_del_periodo>`;
}
