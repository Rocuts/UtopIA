// Calendario 2027: contraste con fechas publicadas (búsqueda web del
// 27-dic-2026, fuentes secundarias citadas en ../nacional-2027.ts).
import { describe, expect, it } from 'vitest';
import { valorParaLiquidar } from '@/lib/normativa/parametros-anuales';
import { esDiaHabilDian } from '../festivos';
import {
  ANIOS_CON_CALENDARIO,
  CALENDAR_2027,
  getAvailableCities,
  getMunicipalCalendar,
  getNationalDeadlines,
  getObligacionesNoCubiertas,
  UVT_2026,
} from '../index';
import { NACIONAL_2027 } from '../nacional-2027';

const ORDEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

function dias(obligacion: string, mes: string): number[] {
  const filas = NACIONAL_2027.filter((d) => d.obligation.includes(obligacion) && d.dueDate.startsWith(mes));
  expect(filas, `${obligacion} ${mes}`).toHaveLength(10);
  return ORDEN.map((n) => Number(filas.find((d) => d.nitDigit === n)!.dueDate.slice(8)));
}

// Lo contrastado en cada caso es el rango (primer y último dígito); los días
// intermedios son la regla de días hábiles.
describe('NACIONAL_2027 — fechas publicadas por terceros', () => {
  it.each([
    ['Retención en la Fuente', '2027-01', [13, 14, 15, 18, 19, 20, 21, 22, 25, 26]],
    ['IVA — Bimestral', '2027-01', [13, 14, 15, 18, 19, 20, 21, 22, 25, 26]],
    ['IVA — Cuatrimestral', '2027-01', [13, 14, 15, 18, 19, 20, 21, 22, 25, 26]],
    ['Grandes Contribuyentes — Cuota 1', '2027-02', [9, 10, 11, 12, 15, 16, 17, 18, 19, 22]],
    ['Grandes Contribuyentes — Decl', '2027-04', [9, 12, 13, 14, 15, 19, 20, 21, 22, 23]],
    ['Personas Jurídicas (Decl', '2027-05', [12, 13, 14, 17, 18, 19, 20, 21, 24, 25]],
    ['Personas Jurídicas — Cuota 2', '2027-07', [13, 14, 15, 16, 19, 21, 22, 23, 26, 27]],
    ['SIMPLE — Declaración Anual', '2027-04', [15, 15, 19, 19, 20, 20, 21, 21, 22, 22]],
    ['SIMPLE — Declaración de IVA', '2027-02', [15, 15, 16, 16, 17, 17, 18, 18, 19, 19]],
    ['Transferencia — Declaración Informativa', '2027-09', [9, 10, 13, 14, 15, 16, 17, 20, 21, 22]],
    ['País por País', '2027-12', Array(10).fill(15)],
  ])('%s en %s', (obligacion, mes, esperado) => {
    expect(dias(obligacion, mes)).toEqual(esperado);
  });
});

describe('NACIONAL_2027 — invariantes', () => {
  it('trae los diez dígitos por obligación y período, sin duplicados', () => {
    const claves = NACIONAL_2027.map((d) => `${d.obligation}|${d.period}|${d.nitDigit}`);
    expect(new Set(claves).size).toBe(claves.length);
    expect(claves.length % 10).toBe(0);
  });

  it('sólo contiene vencimientos de 2027 y de enero de 2028', () => {
    for (const d of NACIONAL_2027) expect(d.dueDate).toMatch(/^(2027-\d\d|2028-01)-\d\d$/);
  });

  it('ninguna fecha tributaria cae en día no hábil', () => {
    for (const d of NACIONAL_2027.filter((x) => x.estado !== 'plazo_legal')) {
      expect(esDiaHabilDian(d.dueDate), `${d.obligation} ${d.dueDate}`).toBe(true);
    }
  });

  it('nada va como verificado y el estado se lee en la nota', () => {
    for (const d of NACIONAL_2027) {
      expect(d.verified).toBe(false);
      expect(d.estado).toBeDefined();
    }
    const feb = NACIONAL_2027.find((d) => d.dueDate.startsWith('2027-02') && d.estado !== 'plazo_legal')!;
    expect(feb.notes).toMatch(/^Calculado según Decreto 2229 de 2023, pendiente de confirmación por la DIAN/);
  });

  it('no emite impuesto al patrimonio y lo declara', () => {
    expect(NACIONAL_2027.filter((d) => /patrimonio/i.test(d.obligation))).toEqual([]);
    expect(getObligacionesNoCubiertas(2027).join()).toMatch(/patrimonio.*Ley 2646 de 2026/);
  });

  it('las obligaciones no tributarias llevan su fecha legal', () => {
    const fecha = (re: RegExp) => new Set(NACIONAL_2027.filter((d) => re.test(d.obligation)).map((d) => d.dueDate));
    expect([...fecha(/intereses a las cesantías/)]).toEqual(['2027-01-31']);
    expect([...fecha(/Consignación de cesantías/)]).toEqual(['2027-02-14']);
    expect([...fecha(/matrícula mercantil/)]).toEqual(['2027-03-31']);
  });
});

describe('consulta por año', () => {
  it('un año sin calendario responde vacío, no con otro año', () => {
    expect(ANIOS_CON_CALENDARIO).toEqual([2026, 2027]);
    for (const year of [2025, 2028]) {
      expect(getNationalDeadlines(undefined, year)).toEqual([]);
      expect(getMunicipalCalendar('Bogotá', year)).toBeNull();
      expect(getAvailableCities(year)).toEqual([]);
      expect(getObligacionesNoCubiertas(year)).toEqual([]);
    }
  });

  it('la UVT sale del registro de parámetros; 2027 nunca hereda la de 2026', () => {
    expect(UVT_2026).toBe(valorParaLiquidar('UVT', 2026));
    expect(CALENDAR_2027.uvt).toBe(valorParaLiquidar('UVT', 2027));
    expect(CALENDAR_2027.uvt).not.toBe(UVT_2026);
  });

  it('municipal 2027: sólo fechas ya fijadas para cerrar 2026; el resto N/D', () => {
    expect(getAvailableCities(2027)).toEqual(getAvailableCities(2026));
    for (const ciudad of getAvailableCities(2027)) {
      const cal = getMunicipalCalendar(ciudad, 2027)!;
      expect(cal.sinResolucion, ciudad).toMatch(/2027/);
      expect(cal.deadlines.some((d) => d.dueDate === 'pendiente')).toBe(true);
      for (const d of cal.deadlines) expect(d.dueDate).toMatch(/^(pendiente|2027-0[12]-\d\d)$/);
    }
    expect(getMunicipalCalendar('cali', 2027)!.deadlines).toHaveLength(1);
  });

  it('ICA de Bogotá 2026 sigue la Resolución SDH-000195 de 2025', () => {
    const ica = getMunicipalCalendar('bogota', 2026)!.deadlines.filter((d) => d.obligation === 'ICA Bimestral');
    expect(ica.map((d) => d.dueDate)).toEqual([
      '2026-04-10', '2026-06-12', '2026-08-21', '2026-10-09', '2026-12-11', '2027-02-12',
    ]);
  });
});
