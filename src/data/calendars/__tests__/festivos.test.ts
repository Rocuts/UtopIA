// Festivos de Colombia: dos conjuntos distintos (laboral y plazos DIAN).
// 2027 contrastado con listas publicadas (Infobae 10-dic-2026, buk.co).
import { describe, expect, it } from 'vitest';
import {
  diaCivicoPazNaturaleza,
  diasNoHabilesDian,
  esDiaHabilDian,
  esDiaHabilLaboral,
  festivosNacionales,
  listaFestivosNacionales,
  nesimoDiaHabilDian,
  tieneCoberturaPlazosDian,
} from '../festivos';

describe('festivos nacionales (uso laboral y contable)', () => {
  it('2025 tiene 18: la Ley 2578 de 2026 no se aplica hacia atrás', () => {
    expect([...festivosNacionales(2025)]).toEqual([
      '2025-01-01', '2025-01-06', '2025-03-24', '2025-04-17', '2025-04-18', '2025-05-01',
      '2025-06-02', '2025-06-23', '2025-06-30', '2025-07-20', '2025-08-07', '2025-08-18',
      '2025-10-13', '2025-11-03', '2025-11-17', '2025-12-08', '2025-12-25',
    ]);
    // 17 fechas distintas: en 2025 Sagrado Corazón y San Pedro cayeron ambos el 30-jun.
    expect(listaFestivosNacionales(2025)).toHaveLength(18);
  });

  it('2026 incluye el lunes 13 de julio (Ley 2578 de 2026)', () => {
    expect([...festivosNacionales(2026)]).toEqual([
      '2026-01-01', '2026-01-12', '2026-03-23', '2026-04-02', '2026-04-03', '2026-05-01',
      '2026-05-18', '2026-06-08', '2026-06-15', '2026-06-29', '2026-07-13', '2026-07-20',
      '2026-08-07', '2026-08-17', '2026-10-12', '2026-11-02', '2026-11-16', '2026-12-08',
      '2026-12-25',
    ]);
  });

  it('2027 coincide con las listas publicadas', () => {
    expect([...festivosNacionales(2027)]).toEqual([
      '2027-01-01', '2027-01-11', '2027-03-22', '2027-03-25', '2027-03-26', '2027-05-01',
      '2027-05-10', '2027-05-31', '2027-06-07', '2027-07-05', '2027-07-12', '2027-07-20',
      '2027-08-07', '2027-08-16', '2027-10-18', '2027-11-01', '2027-11-15', '2027-12-08',
      '2027-12-25',
    ]);
  });
});

describe('Día Cívico (Decreto 500 de 2024): corre plazos DIAN, no es festivo laboral', () => {
  it('es el tercer viernes de abril desde 2024', () => {
    expect(diaCivicoPazNaturaleza(2023)).toBeNull();
    expect(diaCivicoPazNaturaleza(2024)).toBe('2024-04-19');
    expect(diaCivicoPazNaturaleza(2026)).toBe('2026-04-17');
    expect(diaCivicoPazNaturaleza(2027)).toBe('2027-04-16');
  });

  it('distingue ambos usos', () => {
    expect(festivosNacionales(2027).has('2027-04-16')).toBe(false);
    expect(diasNoHabilesDian(2027).has('2027-04-16')).toBe(true);
    expect(esDiaHabilLaboral('2027-04-16')).toBe(true);
    expect(esDiaHabilDian('2027-04-16')).toBe(false);
    expect(esDiaHabilLaboral('2027-04-17')).toBe(false); // sábado
  });
});

describe('n-ésimo día hábil para plazos DIAN', () => {
  it('julio de 2026 reproduce la tabla del Comunicado DIAN 092 del 2-jul-2026', () => {
    const dias = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16].map((n) => nesimoDiaHabilDian(2026, 7, n));
    expect(dias).toEqual([
      '2026-07-09', '2026-07-10', '2026-07-14', '2026-07-15', '2026-07-16',
      '2026-07-17', '2026-07-21', '2026-07-22', '2026-07-23', '2026-07-24',
    ]);
  });

  it('falla de forma explícita fuera de la cobertura revisada', () => {
    expect(tieneCoberturaPlazosDian(2027, 12)).toBe(true);
    expect(tieneCoberturaPlazosDian(2028, 1)).toBe(true);
    expect(() => nesimoDiaHabilDian(2028, 2, 7)).toThrow(/festivos verificado/i);
    expect(() => nesimoDiaHabilDian(2025, 5, 7)).toThrow(/festivos verificado/i);
    expect(() => nesimoDiaHabilDian(2027, 2, 25)).toThrow(/No hay 25/);
  });
});
