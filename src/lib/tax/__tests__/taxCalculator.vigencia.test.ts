// Ley 2646 de 2026: el SIMPLE, la tabla del Art. 241 y la sobretasa del
// Art. 240 cambian para el año gravable 2027. El calculador sólo tiene
// tabuladas las reglas de 2026: para otro año devuelve N/D con motivo, nunca
// las cifras de 2026 en silencio.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AnioGravableNoDisponibleError,
  compararRegimenes,
  compare,
  computeOrdinario,
  computeSimple,
  impuestoArt241,
  semaforoResponsabilidadIvaInc,
  semaforoTopeSimple,
  SMMLV_POR_ANIO,
  topeOrdinario,
  topeSimple,
  umbralNoResponsableIvaInc,
} from '../taxCalculator';

afterEach(() => vi.unstubAllEnvs());
const conUvt2027 = () =>
  vi.stubEnv('UTOPIA_UVT_OFICIAL', '2027=55673|Resolución DIAN 000999 del 30-dic-2026');

const opts = { margin: 0.2, icaRate: 0.00966 } as const;

describe('año gravable 2026 — sin cambios', () => {
  it('pasar 2026 da lo mismo que omitirlo', () => {
    expect(compare(300_000_000, { ...opts, anioGravable: 2026 })).toEqual(
      compare(300_000_000, opts),
    );
    expect(impuestoArt241(200_000_000, 2026)).toBe(impuestoArt241(200_000_000));
    expect(topeSimple()).toBe(5_237_400_000);
    expect(umbralNoResponsableIvaInc()).toBe(183_309_000);
    expect(topeOrdinario()).toBe(73_323_600);
  });

  it('el resultado dice de qué año son las reglas', () => {
    const r = compare(300_000_000, opts);
    expect(r.anioGravable).toBe(2026);
    expect(r.advertencias.join(' ')).toMatch(/año gravable 2026.*Ley 2646 de 2026/);
  });

  it('compararRegimenes 2026 devuelve la comparación de siempre', () => {
    const r = compararRegimenes(300_000_000, { ...opts, anioGravable: 2026 });
    expect(r).toMatchObject({ estado: 'liquidado', anioGravable: 2026 });
    if (r.estado === 'liquidado') expect(r.resultado).toEqual(compare(300_000_000, opts));
  });
});

describe('año gravable 2027 — N/D con motivo', () => {
  it('compararRegimenes no entrega cifras y explica por qué', () => {
    const r = compararRegimenes(300_000_000, { ...opts, anioGravable: 2027 });
    expect(r.estado).toBe('nd');
    if (r.estado !== 'nd') return;
    expect(r.motivo).toMatch(/N\/D/);
    expect(r.motivo).toMatch(/2027/);
    expect(r.avisos.map((a) => a.claveCalculo)).toEqual(
      expect.arrayContaining(['simple_tarifa', 'simple_tope', 'renta_pn_tarifa']),
    );
    expect(r).not.toHaveProperty('resultado');
  });

  it('sigue N/D aunque ya exista la UVT 2027: la regla cambió, no sólo el valor', () => {
    conUvt2027();
    expect(compararRegimenes(300_000_000, { ...opts, anioGravable: 2027 }).estado).toBe('nd');
    expect(() => computeSimple(1e8, 'tiendas', { anioGravable: 2027 })).toThrow(
      AnioGravableNoDisponibleError,
    );
    expect(() => computeOrdinario(1e8, { anioGravable: 2027 })).toThrow(/Art\. 241/);
    expect(() =>
      computeOrdinario(1e8, { anioGravable: 2027, tipoContribuyente: 'persona_juridica' }),
    ).toThrow(/Art\. 240/);
    expect(() => topeSimple(2027)).toThrow(/Art\. 905/);
    expect(() => semaforoTopeSimple(1e8, 2027)).toThrow(/Art\. 905/);
    expect(() => topeOrdinario(2027)).toThrow(/Art\. 592/);
  });

  it('el umbral de IVA (3.500 UVT) sólo espera la UVT oficial', () => {
    expect(() => umbralNoResponsableIvaInc(2027)).toThrow(/UVT/);
    conUvt2027();
    expect(umbralNoResponsableIvaInc(2027)).toBe(3_500 * 55_673);
    expect(semaforoResponsabilidadIvaInc(100_000_000, 2027).tope).toBe(3_500 * 55_673);
  });

  it('un año anterior sin reglas tabuladas tampoco usa las de 2026', () => {
    expect(compararRegimenes(300_000_000, { ...opts, anioGravable: 2024 }).estado).toBe('nd');
  });
});

describe('SMMLV por año — registro único', () => {
  it('incluye 2027 (Decreto 1985 de 2026) y no inventa 2028', () => {
    expect(SMMLV_POR_ANIO[2027]).toBe(1_927_746);
    expect(SMMLV_POR_ANIO[2028]).toBeUndefined();
  });
});
