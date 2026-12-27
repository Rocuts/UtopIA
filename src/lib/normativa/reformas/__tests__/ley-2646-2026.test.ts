import { describe, expect, it } from 'vitest';
import {
  MEDIDAS_LEY_2646,
  alivioLey2646Vigente,
  avisosDeVigencia,
  reglaBloqueadaPorReforma,
  type ClaveCalculoReforma,
} from '../ley-2646-2026';

const CLAVES = [...new Set(MEDIDAS_LEY_2646.flatMap((m) => m.afecta))];

describe('Ley 2646 de 2026 — medidas', () => {
  it('cada medida trae artículos, vigencia y fuentes; ninguna se declara primaria', () => {
    expect(new Set(MEDIDAS_LEY_2646.map((m) => m.id)).size).toBe(MEDIDAS_LEY_2646.length);
    for (const m of MEDIDAS_LEY_2646) {
      expect(m.articulos.length, m.id).toBeGreaterThan(0);
      expect(m.afecta.length, m.id).toBeGreaterThan(0);
      expect(m.vigenteDesde, m.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(m.fuentes.every((f) => f.startsWith('https://')), m.id).toBe(true);
      // Ningún texto se cotejó con el Diario Oficial: no puede decir 'primaria'.
      expect(m.verificacion, m.id).not.toBe('primaria');
      // "Coincidente" exige al menos dos fuentes.
      if (m.verificacion === 'coincidente') expect(m.fuentes.length, m.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('la ley no es retroactiva: AG ≤ 2026 no recibe avisos en ninguna clave (Arts. 338 y 363 C.P.)', () => {
    for (const claveCalculo of CLAVES) {
      for (const anioGravable of [2020, 2025, 2026]) {
        expect(avisosDeVigencia({ claveCalculo, anioGravable }), claveCalculo).toEqual([]);
        expect(reglaBloqueadaPorReforma({ claveCalculo, anioGravable })).toBe(false);
      }
    }
  });

  it.each<ClaveCalculoReforma>([
    'renta_pn_tarifa',
    'dividendos_pn',
    'patrimonio_pn',
    'simple_tope',
    'simple_tarifa',
    'retencion_laboral',
    'exoneracion_114_1',
  ])('AG 2027: %s bloquea la regla de 2026 con aviso tipado', (claveCalculo) => {
    const avisos = avisosDeVigencia({ claveCalculo, anioGravable: 2027 });
    expect(avisos.length).toBeGreaterThan(0);
    expect(avisos.some((a) => a.bloqueante)).toBe(true);
    expect(reglaBloqueadaPorReforma({ claveCalculo, anioGravable: 2027 })).toBe(true);
    for (const a of avisos) {
      expect(a).toMatchObject({ codigo: 'LEY_2646_2026', claveCalculo, anioGravable: 2027 });
      expect(a.mensaje).toContain('Ley 2646 de 2026');
      expect(a.mensajeEn).toContain('Law 2646 of 2026');
    }
  });

  it('respeta el inicio diferido y el final de cada medida', () => {
    // Exentos del Art. 477 (energía solar): cambia desde 2029.
    expect(avisosDeVigencia({ claveCalculo: 'iva_exentos', anioGravable: 2028 })).toEqual([]);
    expect(avisosDeVigencia({ claveCalculo: 'iva_exentos', anioGravable: 2029 })).not.toEqual([]);
    // Sobretasa del par. 8 del Art. 240: AG 2027 a 2030.
    const sobretasa = (a: number) =>
      avisosDeVigencia({ claveCalculo: 'renta_pj_tarifa', anioGravable: a }).map((x) => x.medidaId);
    expect(sobretasa(2030)).toContain('sobretasa_pj_par8');
    expect(sobretasa(2031)).not.toContain('sobretasa_pj_par8');
  });

  it('una medida optativa avisa sin bloquear', () => {
    const [aviso] = avisosDeVigencia({ claveCalculo: 'descuento_ica_gmf', anioGravable: 2027 });
    expect(aviso.bloqueante).toBe(false);
  });

  it('rechaza un año que no es entero en vez de callar', () => {
    expect(() => avisosDeVigencia({ claveCalculo: 'gmf', anioGravable: NaN })).toThrow(RangeError);
  });

  it('el alivio de sanciones e intereses rige del 24-dic-2026 al 30-jun-2027 (hora Colombia)', () => {
    expect(alivioLey2646Vigente(new Date('2026-12-24T04:59:00Z'))).toBe(false);
    expect(alivioLey2646Vigente(new Date('2026-12-24T05:00:00Z'))).toBe(true);
    expect(alivioLey2646Vigente(new Date('2027-07-01T04:59:00Z'))).toBe(true);
    expect(alivioLey2646Vigente(new Date('2027-07-01T05:00:00Z'))).toBe(false);
  });
});
