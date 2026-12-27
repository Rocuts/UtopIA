// Costo laboral por periodo: cifras 2027 calculadas a mano.
// SMMLV 2027 $1.927.746 (Decreto 1985/2026); auxilio $294.254 (Decreto 1986/2026).
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  aporteIndependiente,
  costoEmpleado,
  salarioIntegralMinimo,
} from '@/lib/payroll/prestaciones';
import {
  cambiosLaboralesProximos,
  NOTA_CONDICION_114_1_2027,
  NOTA_VERIFICACION_LEY_2646,
  fechaISO,
  plazosCesantias,
  tarifaFondoSolidaridad,
  tarifaSaludTrabajador,
} from '@/lib/payroll/normativa-laboral';

const ENERO = '2027-01-31';
const BENEF = { empleadorBeneficiario114_1: true } as const;

afterEach(() => vi.useRealTimers());

describe('año del periodo', () => {
  it('sin fecha usa el día en America/Bogota, no en UTC', () => {
    // 1-ene-2027 03:00 UTC todavía es 31-dic-2026 en Bogotá.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T03:00:00Z') });
    expect(costoEmpleado(1_750_905).smmlvCop).toBe(1_750_905);
    vi.setSystemTime(new Date('2027-01-01T05:00:00Z'));
    expect(costoEmpleado(1_927_746).smmlvCop).toBe(1_927_746);
  });

  it('un año sin SMMLV expedido lanza: no se usa el de otro año', () => {
    expect(() => costoEmpleado(3_000_000, 1, { fecha: '2028-01-15' })).toThrow(/2028/);
    expect(() => costoEmpleado(3_000_000, 1, { fecha: '2025-12-15' })).toThrow(/2025/);
  });

  it('rechaza fechas mal formadas', () => {
    expect(() => fechaISO('31/01/2027')).toThrow(RangeError);
  });
});

describe('costoEmpleado 2027', () => {
  it('salario mínimo, empleador beneficiario', () => {
    const b = costoEmpleado(1_927_746, 1, { ...BENEF, fecha: ENERO });
    expect(b.exoneracion114_1Estado).toBe('aplicada');
    expect(b.pensionCop).toBeCloseTo(231_329.52, 2); // 12 %
    expect(b.arlCop).toBeCloseTo(10_062.83, 2); // 0,522 %
    expect(b.cajaCop).toBeCloseTo(77_109.84, 2); // 4 %
    expect(b.saludCop + b.senaCop + b.icbfCop).toBe(0);
    // La condición declarada en 2026 no se da por vigente en silencio.
    expect(b.notas).toEqual([NOTA_CONDICION_114_1_2027, NOTA_VERIFICACION_LEY_2646]);
    expect(costoEmpleado(1_927_746, 1, { ...BENEF, fecha: '2026-12-31' }).notas).not.toContain(
      NOTA_CONDICION_114_1_2027,
    );
  });

  it('exonera HASTA 3 SMMLV ($5.783.238), incluido; un peso más paga sobre el exceso', () => {
    const justo = costoEmpleado(5_783_238, 1, { ...BENEF, fecha: ENERO });
    expect(justo.exoneracion114_1Estado).toBe('aplicada');
    const mas = costoEmpleado(5_783_239, 1, { ...BENEF, fecha: ENERO });
    expect(mas.exoneracion114_1Estado).toBe('parcial');
    expect(mas.saludCop).toBeCloseTo(0.15, 6);
  });

  it('$8.000.000: 15 % / 5 % / 3 % sobre el exceso de $2.216.762', () => {
    const b = costoEmpleado(8_000_000, 1, { ...BENEF, fecha: ENERO });
    expect(b.saludCop).toBeCloseTo(332_514.3, 2);
    expect(b.icbfCop).toBeCloseTo(110_838.1, 2);
    expect(b.senaCop).toBeCloseTo(66_502.86, 2);
    expect(b.notas.join(' ')).toMatch(/Ley 2646 de 2026/);
    // El mismo salario en 2026 seguía totalmente exonerado (< 10 SMMLV).
    const antes = costoEmpleado(8_000_000, 1, { ...BENEF, fecha: '2026-12-31' });
    expect(antes.saludCop + antes.icbfCop + antes.senaCop).toBe(0);
  });

  it('empleador no beneficiario: tarifas plenas, sin cambio en 2027', () => {
    const b = costoEmpleado(8_000_000, 1, { empleadorBeneficiario114_1: false, fecha: ENERO });
    expect([b.saludCop, b.icbfCop, b.senaCop]).toEqual([680_000, 240_000, 160_000]);
  });

  it('sin declarar: ahorro = tarifa plena menos la marginal, nunca negativo', () => {
    const b = costoEmpleado(8_000_000, 1, { fecha: ENERO });
    expect(b.exoneracion114_1Estado).toBe('sin_confirmar');
    expect(b.notas).toContain(NOTA_VERIFICACION_LEY_2646);
    expect(b.ahorroPotencial114_1Cop).toBeCloseTo(1_080_000 - 509_855.26, 2);
    // Desde ≈7,3 SMMLV la tarifa marginal supera a la plena.
    expect(costoEmpleado(18_000_000, 1, { fecha: ENERO }).ahorroPotencial114_1Cop).toBe(0);
  });

  it('tope del IBC: 25 SMMLV de 2027 = $48.193.650', () => {
    expect(costoEmpleado(60_000_000, 1, { fecha: ENERO }).ibcCop).toBe(48_193_650);
  });

  it('salario integral mínimo $25.060.698; IBC 70 % = $17.542.488,60', () => {
    expect(salarioIntegralMinimo(ENERO)).toBe(25_060_698);
    const b = costoEmpleado(25_060_698, 1, {
      salarioIntegral: true, empleadorBeneficiario114_1: false, fecha: ENERO,
    });
    expect(b.ibcCop).toBeCloseTo(17_542_488.6, 2);
    expect(b.pensionCop).toBeCloseTo(2_105_098.63, 2);
    expect(b.primaCop + b.cesantiasCop + b.interesesCesantiasCop).toBe(0);
  });

  it('un integral válido en 2026 no tumba la nómina de enero: se calcula y se advierte', () => {
    const b = costoEmpleado(23_000_000, 1, { salarioIntegral: true, fecha: ENERO });
    expect(b.notas.join(' ')).toMatch(/\$25\.060\.698/);
    expect(() => costoEmpleado(22_000_000, 1, { salarioIntegral: true, fecha: ENERO })).toThrow(RangeError);
  });

  it('un salario por debajo del mínimo del año se advierte', () => {
    expect(costoEmpleado(1_750_905, 1, { fecha: ENERO }).notas.join(' ')).toMatch(/\$1\.927\.746/);
    expect(costoEmpleado(1_750_905, 1, { fecha: '2026-12-31' }).notas).toEqual([]);
  });
});

describe('aporteIndependiente 2027', () => {
  it('piso de 1 SMMLV 2027 y salud 12,5 % hasta 3 SMMLV', () => {
    const a = aporteIndependiente(2_000_000, { fecha: ENERO });
    expect(a.baseCotizacionCop).toBe(1_927_746);
    expect(a.totalMensualCop).toBeCloseTo(549_407.61, 2); // 28,5 %
    expect(a.totalIncompleto).toBe(false);
  });

  it('base mayor de 3 SMMLV: salud y total N/D, no cero', () => {
    const a = aporteIndependiente(15_000_000, { fecha: ENERO }); // base 6.000.000
    expect(a.saludCop).toBeNull();
    expect(a.totalMensualCop).toBeNull();
    expect(a.totalIncompleto).toBe(true);
    expect(a.pensionCop).toBeCloseTo(960_000, 2);
  });
});

describe('tramos de la persona', () => {
  const S = 1_927_746;
  it('salud del dependiente 2027, límites incluidos en el tramo inferior', () => {
    const t = (n: number) => tarifaSaludTrabajador(n, ENERO);
    expect([t(3 * S), t(3 * S + 1), t(4 * S), t(4 * S + 1)]).toEqual([0.04, 0.045, 0.045, 0.055]);
    expect([t(10 * S), t(10 * S + 1), t(20 * S), t(20 * S + 1)]).toEqual([0.055, 0.06, 0.06, 0.065]);
    expect(tarifaSaludTrabajador(20 * 1_750_905, '2026-12-31')).toBe(0.04);
  });

  it('Fondo de Solidaridad Pensional: Ley 797/2003 y N/D desde el 1-abr-2027', () => {
    const t = (n: number) => tarifaFondoSolidaridad(n * S, '2027-03-31').tarifa;
    expect([3.99, 4, 15.9, 16, 17, 18, 19, 20, 20.1].map(t)).toEqual([
      0, 0.01, 0.01, 0.012, 0.014, 0.016, 0.018, 0.018, 0.02,
    ]);
    expect(tarifaFondoSolidaridad(4 * S, '2027-04-01').tarifa).toBeNull();
    expect(tarifaFondoSolidaridad(3 * S, '2027-04-01').tarifa).toBe(0);
  });
});

describe('calendario', () => {
  it('próximos cambios: el dominical del 100 % se anuncia hasta el 30-jun-2027', () => {
    expect(cambiosLaboralesProximos('2026-12-27').map((c) => c.desde)).toEqual([
      '2027-01-01', '2027-04-01', '2027-07-01',
    ]);
    expect(cambiosLaboralesProximos('2027-06-30').map((c) => c.desde)).toEqual(['2027-07-01']);
    expect(cambiosLaboralesProximos('2027-07-01')).toEqual([]);
  });

  it('cesantías de 2026: ambos plazos caen en domingo; se recomienda el viernes', () => {
    expect(plazosCesantias(2026)).toEqual({
      intereses: { limite: '2027-01-31', recomendado: '2027-01-29' },
      consignacion: { limite: '2027-02-14', recomendado: '2027-02-12' },
    });
  });
});
