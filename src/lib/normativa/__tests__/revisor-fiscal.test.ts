import { describe, expect, it } from 'vitest';
import { determinarRevisorFiscal, topesRevisorFiscal } from '../revisor-fiscal';

const t2026 = topesRevisorFiscal(2026)!;
const cifras = (activos: bigint | null, ingresos: bigint | null) => ({ activosCents: activos, ingresosCents: ingresos });
const CERO = BigInt(0);
const UNO = BigInt(1);

describe('obligación de tener revisor fiscal', () => {
  it('mide las cifras del año anterior con el salario mínimo de ese año', () => {
    expect(t2026).toMatchObject({ anioCifras: 2025, activosCents: BigInt('711750000000'), ingresosCents: BigInt('427050000000') });
    expect(topesRevisorFiscal(2027)).toMatchObject({ activosCents: BigInt('875452500000'), ingresosCents: BigInt('525271500000') });
    expect(topesRevisorFiscal(2030)).toBeNull();
  });

  it('llegar justo al tope obliga; un centavo menos, no', () => {
    expect(determinarRevisorFiscal('sas', cifras(t2026.activosCents, CERO), t2026)).toEqual({ obligada: true, motivos: ['activos'] });
    expect(determinarRevisorFiscal('ltda', cifras(CERO, t2026.ingresosCents), t2026)).toEqual({ obligada: true, motivos: ['ingresos'] });
    expect(determinarRevisorFiscal('sas', cifras(t2026.activosCents - UNO, t2026.ingresosCents - UNO), t2026)).toEqual({ obligada: false });
  });

  it('la S.A. y la sucursal extranjera siempre; la S.A.S. no por ser por acciones', () => {
    expect(determinarRevisorFiscal('acciones', cifras(null, null), t2026)).toEqual({ obligada: true, motivos: ['forma'] });
    expect(determinarRevisorFiscal('sucursal', cifras(CERO, CERO), t2026)).toMatchObject({ obligada: true });
    expect(determinarRevisorFiscal('sas', cifras(CERO, CERO), t2026)).toEqual({ obligada: false });
  });

  it('una cifra ausente no se toma como cero', () => {
    expect(determinarRevisorFiscal('sas', cifras(CERO, null), t2026)).toEqual({ obligada: null, falta: ['ingresos'] });
    expect(determinarRevisorFiscal('sas', cifras(t2026.activosCents, null), t2026)).toMatchObject({ obligada: true });
  });
});
