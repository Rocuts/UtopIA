import { describe, expect, it } from 'vitest';
import { groupPending, todayInColombia } from '../pending';
import type { Alert } from '../types';

const vence = (dueDate: string, nitDigit: number, obligation = 'IVA'): Alert => ({
  id: `${obligation}${dueDate}${nitDigit}`,
  severity: 'warn',
  area: 'escudo',
  title: 'x',
  description: 'y',
  createdAt: `${dueDate}T00:00:00.000Z`,
  source: 'deadline',
  deadline: { obligation, period: '2026-6', dueDate, nitDigit, legalBasis: 'Decreto' },
});

describe('groupPending', () => {
  it('junta las fechas de una obligación en un rango y cuenta desde la primera', () => {
    const { month } = groupPending(
      [vence('2027-01-15', 3), vence('2027-01-12', 1), vence('2027-01-25', 0)],
      '2026-12-27',
    );
    expect(month).toHaveLength(1);
    expect(month[0]).toMatchObject({ from: '2027-01-12', to: '2027-01-25', days: 16 });
  });

  it('separa por cercanía y ordena por fecha', () => {
    const g = groupPending(
      [vence('2027-03-01', 1, 'Renta'), vence('2027-01-03', 1, 'ICA'), vence('2026-12-28', 1, 'Retención')],
      '2026-12-27',
    );
    expect(g.week.map((i) => i.title)).toEqual(['Retención', 'ICA']);
    expect(g.later.map((i) => i.title)).toEqual(['Renta']);
  });

  it('lo que no tiene fecha es algo por corregir y conserva su enlace', () => {
    const erp: Alert = {
      id: 'erp', severity: 'critical', area: 'global', title: 'ERP', description: '',
      createdAt: '2026-12-27T00:00:00Z', source: 'erp', actionHref: '/workspace/settings',
    };
    expect(groupPending([erp], '2026-12-27').fix[0]).toMatchObject({ href: '/workspace/settings', days: null });
  });

  it('usa la fecha de Colombia, no la UTC', () => {
    expect(todayInColombia(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-31');
  });
});
