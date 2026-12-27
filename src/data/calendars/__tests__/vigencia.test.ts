import { describe, expect, it, vi } from 'vitest';
import { aniosDeVencimientos, anioBogota, cargarVencimientos, unirCalendarios } from '../vigencia';

const f = (dueDate: string, de = '') => ({ dueDate, de });
const DIC = new Date('2026-12-27T15:00:00Z');

describe('año de Colombia', () => {
  it('cambia a medianoche de Bogotá, no a la de UTC', () => {
    expect(anioBogota(new Date('2027-01-01T04:59:59Z'))).toBe(2026);
    expect(anioBogota(new Date('2027-01-01T05:00:00Z'))).toBe(2027);
  });

  it('consulta el año siguiente sólo cuando el horizonte lo alcanza', () => {
    expect(aniosDeVencimientos(new Date('2026-07-01T15:00:00Z'))).toEqual([2026]);
    expect(aniosDeVencimientos(DIC)).toEqual([2026, 2027]);
    expect(aniosDeVencimientos(new Date('2027-01-01T05:00:00Z'))).toEqual([2027]);
  });
});

describe('unión de dos calendarios', () => {
  const actual = [f('2026-12-10', 'a'), f('2027-01-13', 'a')];

  it('enero sale una sola vez, del calendario del año siguiente', () => {
    const r = unirCalendarios(actual, [f('2027-01-13', 's'), f('2027-02-09', 's')], DIC);
    expect(r).toEqual([f('2026-12-10', 'a'), f('2027-01-13', 's'), f('2027-02-09', 's')]);
  });

  it('incluye completo el mes que toca el horizonte y nada posterior', () => {
    // 27-dic + 90 días = 27-mar.
    const r = unirCalendarios([], [f('2027-03-09'), f('2027-03-31'), f('2027-04-09')], DIC);
    expect(r.map((d) => d.dueDate)).toEqual(['2027-03-09', '2027-03-31']);
  });

  it('sin calendario del año siguiente conserva enero del actual', () => {
    expect(unirCalendarios(actual, [], DIC)).toEqual(actual);
  });
});

describe('cargarVencimientos', () => {
  it('un fallo al leer el año siguiente no oculta el actual', async () => {
    const obtener = vi.fn(async (anio: number) => {
      if (anio === 2027) throw new Error('caído');
      return [f('2026-12-28')];
    });
    expect(await cargarVencimientos(obtener, DIC)).toEqual([f('2026-12-28')]);
    expect(obtener.mock.calls.map(([a]) => a)).toEqual([2026, 2027]);
  });

  it('un fallo del año en curso sí se propaga', async () => {
    await expect(cargarVencimientos(async () => { throw new Error('caído'); }, DIC)).rejects.toThrow('caído');
  });
});
