import { describe, expect, it } from 'vitest';
import { defaultEntryDate, inPeriod } from '../periods';

const dic = { startsAt: '2026-12-01T00:00:00.000Z', endsAt: '2026-12-31T23:59:59.999Z' };
const cierre = { startsAt: '2026-12-31T23:59:59.999Z', endsAt: '2026-12-31T23:59:59.999Z' };

describe('fecha propuesta para un asiento', () => {
  it('hoy si cae en el periodo; si no, su último día', () => {
    expect(defaultEntryDate(dic, '2026-12-27')).toBe('2026-12-27');
    expect(defaultEntryDate(dic, '2027-01-02')).toBe('2026-12-31');
    expect(defaultEntryDate(cierre, '2027-01-02')).toBe('2026-12-31');
    expect(defaultEntryDate(null, '2027-01-02')).toBe('2027-01-02');
  });

  it('los días extremos pertenecen al periodo', () => {
    expect(['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01'].map((d) => inPeriod(dic, d))).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });
});
