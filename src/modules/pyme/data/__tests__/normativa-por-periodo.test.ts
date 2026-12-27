// Normativa y liquidación por periodo. Los valores esperados están calculados a
// mano con SMMLV 2027 $1.927.746 y auxilio $294.254 (Decretos 1985 y 1986/2026).
import { describe, expect, it } from 'vitest';
import { NORMATIVA_2026, normativaVigente } from '../normativa2026';
import {
  auxTransporteAplicable,
  dias360,
  dominicalDiurnoDia,
  liquidacion,
  liquidacionContrato,
  liquidarMes,
  pagoVacaciones,
  pilaEmpleado,
  pilaEmpleador,
  recargosHora,
  type LineaLiquidacion,
} from '../calc';

const MIN_27 = 1_927_746;

describe('normativaVigente', () => {
  it('2026 deriva exactamente las cifras que estaban escritas', () => {
    expect(NORMATIVA_2026).toMatchObject({
      SMMLV: 1_750_905, AUX_TRANSPORTE: 249_095, TOTAL_MINIMO: 2_000_000,
      JORNADA_SEMANAL: 42, HORAS_MES: 210, HORA_ORDINARIA: 8_338,
      LIM_AUX_TRANSPORTE: 3_501_810, LIM_EXENTO_PARAFISCAL: 17_509_050, UVT: 52_374,
      PILA_AL_SMMLV: {
        empleadorTotal: 289_285, empleadorTotalSinExoneracion: 525_657, empleadoTotal: 140_072,
      },
      PRESTACIONES: {
        primaMensual: 166_667, cesantiasMensual: 166_667, interesesCesMensual: 20_000,
        vacacionesMensual: 72_954, totalMensual: 426_288,
      },
      COSTO_REAL_EMPLEADO_MES: 2_715_573,
    });
  });

  it('2027 al mínimo', () => {
    expect(normativaVigente('2027-01-15')).toMatchObject({
      ANIO: 2027, SMMLV: MIN_27, AUX_TRANSPORTE: 294_254, TOTAL_MINIMO: 2_222_000,
      HORA_ORDINARIA: 9_180, // 1.927.746 ÷ 210 = 9.179,74
      LIM_AUX_TRANSPORTE: 3_855_492, LIM_EXENTO_PARAFISCAL: 5_783_238, // 2 y 3 SMMLV
      RECARGO_DOMINICAL: 0.9,
      PILA_AL_SMMLV: {
        empleadorTotal: 318_502, // 16,522 %
        empleadorTotalSinExoneracion: 578_748, // 30,022 %
        empleadoTotal: 154_220, // 8 %
      },
      PRESTACIONES: {
        primaMensual: 185_167, cesantiasMensual: 185_167, interesesCesMensual: 22_220,
        vacacionesMensual: 80_323, totalMensual: 472_877,
      },
      COSTO_REAL_EMPLEADO_MES: 3_013_379,
    });
  });

  it('la UVT 2027 es proyecto: N/D para liquidar, visible sólo como proyecto', () => {
    const n = normativaVigente('2027-01-15');
    expect(n.UVT).toBeNull();
    expect(n.UVT_PROYECTO).toBe(55_673);
  });

  it('resuelve jornada y dominical dentro del mismo año', () => {
    expect(normativaVigente('2026-07-14').HORAS_MES).toBe(220);
    expect(normativaVigente('2027-06-30').RECARGO_DOMINICAL).toBe(0.9);
    expect(normativaVigente('2027-07-01').RECARGO_DOMINICAL).toBe(1);
  });

  it('un año sin norma lanza', () => {
    expect(() => normativaVigente('2028-01-01')).toThrow(RangeError);
  });
});

describe('nómina del mes 2027', () => {
  const mes = (fecha: string, salario: number, domingosTrabajados = 0) =>
    liquidarMes({
      salario, diasTrabajados: 30, horasExtraDiurnas: 0, domingosTrabajados, otrosDescuentos: 0, fecha,
    });

  it('salario mínimo: neto $2.067.780', () => {
    const r = mes('2027-01-31', MIN_27);
    expect(r.devengado).toBe(2_222_000);
    expect(r.neto).toBeCloseTo(2_067_780.32, 2);
    expect(Math.round(r.costoReal)).toBe(2_540_502);
    expect(r.notas).toEqual([]);
  });

  it('dominical: 90 % hasta el 30-jun-2027 y 100 % desde el 1-jul-2027', () => {
    expect(dominicalDiurnoDia(MIN_27, '2027-06-27')).toBeCloseTo(57_832.38, 2);
    expect(dominicalDiurnoDia(MIN_27, '2027-07-04')).toBeCloseTo(64_258.2, 2);
    expect(mes('2027-07-31', MIN_27, 2).dominicales).toBeCloseTo(128_516.4, 2);
    expect(recargosHora('2027-06-27').dominicalDiurna).toBeCloseTo(17_441.51, 2);
    expect(recargosHora('2027-07-04').dominicalDiurna).toBeCloseTo(18_359.49, 2);
  });

  it('auxilio: el tope de 2 SMMLV es el del año', () => {
    expect(auxTransporteAplicable(3_600_000, '2026-12-31')).toBe(0); // tope 3.501.810
    expect(auxTransporteAplicable(3_600_000, '2027-01-31')).toBe(294_254);
    expect(auxTransporteAplicable(3_855_492, '2027-01-31')).toBe(294_254);
    expect(mes('2027-01-31', 3_855_493).auxProrrateado).toBe(0);
  });

  it('$8.000.000 en marzo: salud 5,5 %, pensión 4 %, FSP 1 %', () => {
    const e = pilaEmpleado(8_000_000, 30, '2027-03-31');
    expect([e.salud, e.pension, e.fsp, e.total]).toEqual([440_000, 320_000, 80_000, 840_000]);
    const r = mes('2027-03-31', 8_000_000);
    expect(r.neto).toBe(7_160_000);
    expect(r.pilaEmpleador.exoneracionParcial).toBe(true);
    expect(r.pilaEmpleador.salud).toBeCloseTo(332_514.3, 2);
  });

  it('desde abril de 2027 el FSP es N/D y el neto lo advierte', () => {
    const r = mes('2027-04-30', 8_000_000);
    expect(r.pilaEmpleado.fsp).toBeNull();
    expect(r.notas[0]).toMatch(/El neto no lo descuenta/);
  });

  it('media quincena: el tramo se decide con el salario del mes, no con el prorrateado', () => {
    const e = pilaEmpleado(8_000_000, 15, '2027-01-31');
    expect(e.tarifaSalud).toBe(0.055);
    expect(e.salud).toBe(220_000);
    // Exceso de medio mes: 4.000.000 − 2.891.619 = 1.108.381 × 15 %.
    expect(pilaEmpleador(8_000_000, 15, { fecha: '2027-01-31' }).salud).toBeCloseTo(166_257.15, 2);
  });
});

describe('dias360', () => {
  it('extremos incluidos, meses de 30 días', () => {
    expect(dias360('2026-01-01', '2026-12-31')).toBe(360);
    expect(dias360('2026-10-01', '2027-01-31')).toBe(120);
    expect(dias360('2027-02-01', '2027-02-28')).toBe(30);
    expect(dias360('2027-01-15', '2027-01-15')).toBe(1);
  });
});

describe('liquidación de contrato entre 2026 y 2027', () => {
  const salarios = [
    { desde: '2026-10-01', salario: 1_750_905 },
    { desde: '2027-01-01', salario: MIN_27 },
  ];
  const linea = (ls: LineaLiquidacion[], c: string, anio: number) =>
    ls.find((l) => l.concepto === c && l.anio === anio);

  it('1-oct-2026 a 31-ene-2027 al mínimo: cada concepto con su año', () => {
    const r = liquidacionContrato({
      fechaIngreso: '2026-10-01', fechaRetiro: '2027-01-31', salarios, causa: 'renuncia',
    });
    expect(r.diasTotales).toBe(120);
    // Cesantías 2026: 2.000.000 × 90/360. Las de 2027: 2.222.000 × 30/360.
    expect(linea(r.lineas, 'cesantias', 2026)?.valor).toBeCloseTo(500_000, 2);
    expect(linea(r.lineas, 'cesantias', 2027)?.valor).toBeCloseTo(185_166.67, 2);
    // Intereses: 500.000 × 12 % × 90/360 y 185.166,67 × 12 % × 30/360.
    expect(linea(r.lineas, 'intereses_cesantias', 2026)?.valor).toBeCloseTo(15_000, 2);
    expect(linea(r.lineas, 'intereses_cesantias', 2027)?.valor).toBeCloseTo(1_851.67, 2);
    // Prima 2026 pagada en diciembre; sólo queda enero.
    expect(linea(r.lineas, 'prima', 2026)).toBeUndefined();
    expect(linea(r.lineas, 'prima', 2027)?.valor).toBeCloseTo(185_166.67, 2);
    // Vacaciones: los 120 días al último salario, sin auxilio: 1.927.746 × 120/720.
    expect(linea(r.lineas, 'vacaciones', 2027)?.valor).toBeCloseTo(321_291, 2);
    expect(r.total).toBeCloseTo(1_208_476, 0);
    expect(r.notas.join(' ')).toMatch(/UVT de 2027/);
  });

  it('después del 14-feb-2027 las cesantías de 2026 se suponen consignadas y se avisa', () => {
    const r = liquidacionContrato({
      fechaIngreso: '2026-10-01', fechaRetiro: '2027-03-31', salarios, causa: 'renuncia',
    });
    expect(linea(r.lineas, 'cesantias', 2026)).toBeUndefined();
    expect(linea(r.lineas, 'cesantias', 2027)?.valor).toBeCloseTo(555_500, 2); // 2.222.000 × 90/360
    expect(r.notas.join(' ')).toMatch(/consignaron hasta el 2026-12-31/);
    const sin = liquidacionContrato({
      fechaIngreso: '2026-10-01', fechaRetiro: '2027-03-31', salarios, causa: 'renuncia',
      cesantiasConsignadasHasta: '2025-12-31',
    });
    expect(linea(sin.lineas, 'cesantias', 2026)?.valor).toBeCloseTo(500_000, 2);
  });

  it('despido: último salario y tramo de 10 SMMLV del año del retiro', () => {
    const alto = 18_000_000; // ≥ 10 SMMLV de 2026 y < 10 SMMLV de 2027
    const r = liquidacionContrato({
      fechaIngreso: '2026-01-01', fechaRetiro: '2027-01-31',
      salarios: [{ desde: '2026-01-01', salario: alto }], causa: 'despido_sin_justa_causa',
    });
    // 30 días + 20 × 30/360 = 31,6667 días × 600.000.
    expect(linea(r.lineas, 'indemnizacion', 2027)?.valor).toBeCloseTo(19_000_000, 2);
    const en2026 = liquidacion({
      salario: alto, auxTransporte: 0, diasTotales: 360, causa: 'despido_sin_justa_causa', fecha: '2026-12-31',
    });
    expect(en2026.indemnizacion).toBeCloseTo(12_000_000, 2); // 20 días
  });

  it('Art. 253 CST: promedia si el salario varió en los tres últimos meses', () => {
    const con = (retiro: string) =>
      linea(
        liquidacionContrato({
          fechaIngreso: '2027-01-01', fechaRetiro: retiro, causa: 'renuncia',
          salarios: [{ desde: '2027-01-01', salario: 4_000_000 }, { desde: '2027-05-01', salario: 5_000_000 }],
        }).lineas, 'cesantias', 2027,
      )?.base;
    // Ene–abr (120 días) a 4.000.000 y mayo–jun (60 días) a 5.000.000.
    expect(con('2027-06-30')).toBeCloseTo(4_333_333.33, 2);
    expect(con('2027-09-30')).toBe(5_000_000);
  });

  it('salario integral: sólo vacaciones', () => {
    const r = liquidacionContrato({
      fechaIngreso: '2026-07-01', fechaRetiro: '2027-06-30', causa: 'renuncia', salarioIntegral: true,
      salarios: [{ desde: '2026-07-01', salario: 25_060_698 }], diasVacacionesDisfrutados: 5,
    });
    expect(r.lineas.map((l) => l.concepto)).toEqual(['vacaciones']);
    expect(r.total).toBeCloseTo(8_353_566, 2); // 10 días × 835.356,60
  });

  it('un año sin parámetros deja la línea y el total en N/D, no en cero', () => {
    const r = liquidacionContrato({
      fechaIngreso: '2025-07-01', fechaRetiro: '2026-01-31', causa: 'renuncia',
      salarios: [{ desde: '2025-07-01', salario: 1_750_905 }],
    });
    expect(linea(r.lineas, 'cesantias', 2025)?.valor).toBeNull();
    expect(r.total).toBeNull();
  });

  it('vacaciones disfrutadas: salario del día en que empiezan (Art. 192 CST)', () => {
    expect(pagoVacaciones(1_750_905, 15)).toBeCloseTo(875_452.5, 2);
  });
});
