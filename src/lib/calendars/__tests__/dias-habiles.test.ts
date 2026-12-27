import { describe, expect, it } from 'vitest';

import { fechaBogota, restarDiasHabiles, sumarDiasHabiles, vencimientoLey1581 } from '../dias-habiles';

describe('fechaBogota', () => {
  it('usa el día calendario de Colombia, no el de UTC', () => {
    // 2026-07-02 21:30 en Bogotá = 2026-07-03 02:30 UTC.
    expect(fechaBogota(new Date('2026-07-03T02:30:00Z'))).toBe('2026-07-02');
    expect(fechaBogota(new Date('2026-07-03T05:00:00Z'))).toBe('2026-07-03');
  });
});

describe('sumarDiasHabiles', () => {
  it('empieza a contar el día siguiente y salta fines de semana', () => {
    expect(sumarDiasHabiles('2026-09-04', 1)).toBe('2026-09-07'); // viernes → lunes
  });

  it('descuenta el festivo de la Ley 2578 trasladado al lunes (2026 y 2027)', () => {
    expect(sumarDiasHabiles('2026-07-10', 1)).toBe('2026-07-14');
    expect(sumarDiasHabiles('2027-07-09', 1)).toBe('2027-07-13');
  });

  it('descuenta los festivos ligados a la Pascua y el cambio de año', () => {
    expect(sumarDiasHabiles('2026-04-01', 1)).toBe('2026-04-06'); // Jueves y Viernes Santo
    expect(sumarDiasHabiles('2026-12-31', 1)).toBe('2027-01-04');
    expect(sumarDiasHabiles('2027-01-08', 1)).toBe('2027-01-12'); // Reyes, lunes 11
  });

  it('recibido en día no hábil: el primer día contado es el siguiente hábil', () => {
    expect(sumarDiasHabiles('2026-09-05', 1)).toBe('2026-09-07');
  });

  it('rechaza una fecha mal formada o un número de días inválido', () => {
    expect(() => sumarDiasHabiles('2026-02-30', 1)).toThrow();
    expect(() => sumarDiasHabiles('hoy', 1)).toThrow();
    expect(() => sumarDiasHabiles('2026-01-05', 0)).toThrow();
  });
});

describe('vencimientoLey1581', () => {
  it('consulta: 10 días hábiles, prórroga hasta 5 más', () => {
    // 1-jul-2026 (mié). Festivos: 13-jul (Ley 2578) y 20-jul.
    expect(vencimientoLey1581('consulta', '2026-07-01')).toEqual({
      venceEl: '2026-07-16',
      prorrogaMaxima: '2026-07-24',
    });
  });

  it('reclamo: 15 días hábiles, prórroga hasta 8 más', () => {
    expect(vencimientoLey1581('reclamo', '2026-07-01')).toEqual({
      venceEl: '2026-07-24',
      prorrogaMaxima: '2026-08-05',
    });
  });

  it('supresión y revocatoria siguen el término del reclamo', () => {
    const reclamo = vencimientoLey1581('reclamo', '2027-07-01');
    expect(vencimientoLey1581('supresion', '2027-07-01')).toEqual(reclamo);
    expect(vencimientoLey1581('revocatoria', '2027-07-01')).toEqual(reclamo);
  });

  it('el Día Cívico de abril no alarga el plazo (vencimiento más temprano)', () => {
    // 17-abr-2026 es Día Cívico (Decreto 500/2024): aquí cuenta como hábil.
    expect(sumarDiasHabiles('2026-04-16', 1)).toBe('2026-04-17');
  });
});

describe('restarDiasHabiles', () => {
  it('cuenta los días hábiles que faltan; negativo si ya venció', () => {
    expect(restarDiasHabiles('2026-07-10', '2026-07-14')).toBe(1);
    expect(restarDiasHabiles('2026-07-14', '2026-07-14')).toBe(0);
    expect(restarDiasHabiles('2026-07-14', '2026-07-10')).toBe(-1);
  });
});
