// ---------------------------------------------------------------------------
// ¿Debe tener revisor fiscal? Regla exacta, sin IA.
// ---------------------------------------------------------------------------
// - Art. 203 C.Co.: siempre las sociedades por acciones (S.A. y comandita por
//   acciones) y las sucursales de compañías extranjeras.
// - Art. 13 par. 2 Ley 43 de 1990: toda sociedad comercial cuyos activos brutos
//   al 31 de diciembre del año anterior SEAN O EXCEDAN 5.000 salarios mínimos,
//   o cuyos ingresos brutos de ese año SEAN O EXCEDAN 3.000.
// - Art. 28 Ley 1258 de 2008 (reglamentado por el Decreto 2020 de 2009): la
//   S.A.S. sólo por esos topes o por ley especial, no por ser por acciones.
//
// Los topes se miden con el salario mínimo del año de las cifras. Fuente:
// Supersociedades, «La sociedad está obligada a tener revisor fiscal por monto
// de activos o ingresos», y su cartilla de la S.A.S.
// ---------------------------------------------------------------------------

import { parametroAnual } from './parametros-anuales';

export const TOPE_ACTIVOS_SMMLV = 5_000;
export const TOPE_INGRESOS_SMMLV = 3_000;

export type FormaSocietaria = 'sas' | 'ltda' | 'acciones' | 'sucursal' | 'otra';

/**
 * El salario de 2025 va aquí y no en `parametros-anuales`: tabularlo allí
 * habilitaría liquidar nómina de 2025, cuyas demás reglas no están verificadas.
 */
const SMMLV_2025 = { valorCop: 1_423_500, norma: 'Decreto 1572 de 2024' };

function salarioDe(anio: number): { valorCop: number; norma: string } | null {
  if (anio === 2025) return SMMLV_2025;
  const p = parametroAnual('SMMLV', anio);
  return p?.estado === 'expedido' ? { valorCop: p.valorCop, norma: p.norma } : null;
}

export interface TopesRevisorFiscal {
  /** Año en que rige la obligación. */
  anio: number;
  /** Año de las cifras: el inmediatamente anterior. */
  anioCifras: number;
  activosCents: bigint;
  ingresosCents: bigint;
  smmlvCents: bigint;
  norma: string;
}

/** Topes en centavos para la obligación del año `anio`, o `null` si falta su salario mínimo. */
export function topesRevisorFiscal(anio: number): TopesRevisorFiscal | null {
  const salario = salarioDe(anio - 1);
  if (!salario) return null;
  const smmlvCents = BigInt(salario.valorCop) * BigInt(100);
  return {
    anio,
    anioCifras: anio - 1,
    smmlvCents,
    activosCents: smmlvCents * BigInt(TOPE_ACTIVOS_SMMLV),
    ingresosCents: smmlvCents * BigInt(TOPE_INGRESOS_SMMLV),
    norma: salario.norma,
  };
}

export type MotivoRevisorFiscal = 'forma' | 'activos' | 'ingresos';

export type DeterminacionRevisorFiscal =
  | { obligada: true; motivos: MotivoRevisorFiscal[] }
  | { obligada: false }
  /** Con lo informado no se puede concluir: falta una cifra que podría superar el tope. */
  | { obligada: null; falta: Array<'activos' | 'ingresos'> };

export function determinarRevisorFiscal(
  forma: FormaSocietaria,
  cifras: { activosCents: bigint | null; ingresosCents: bigint | null },
  topes: TopesRevisorFiscal,
): DeterminacionRevisorFiscal {
  const motivos: MotivoRevisorFiscal[] = [];
  if (forma === 'acciones' || forma === 'sucursal') motivos.push('forma');
  if (cifras.activosCents !== null && cifras.activosCents >= topes.activosCents) motivos.push('activos');
  if (cifras.ingresosCents !== null && cifras.ingresosCents >= topes.ingresosCents) motivos.push('ingresos');
  if (motivos.length > 0) return { obligada: true, motivos };
  const falta: Array<'activos' | 'ingresos'> = [];
  if (cifras.activosCents === null) falta.push('activos');
  if (cifras.ingresosCents === null) falta.push('ingresos');
  return falta.length > 0 ? { obligada: null, falta } : { obligada: false };
}
