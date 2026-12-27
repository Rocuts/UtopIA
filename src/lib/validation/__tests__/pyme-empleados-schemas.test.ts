// contab-nomina-19: validación de salario del empleado (jornada completa ≥
// SMMLV; salario integral ≥ 13 SMMLV y sólo para empleados).
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { createEmpleadoBodySchema, empleadoSalaryIssues } from '../pyme-schemas';
import { SMMLV_2026 } from '@/lib/tax/taxCalculator';

afterEach(() => vi.useRealTimers());

describe('createEmpleadoBodySchema — salario', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-27T15:00:00Z') });
  });

  it('rechaza un empleado con salario inferior al SMMLV (antes lo aceptaba)', () => {
    const r = createEmpleadoBodySchema.safeParse({ nombre: 'Ana', tipo: 'empleado', salarioCop: SMMLV_2026 - 1 });
    expect(r.success).toBe(false);
  });

  it('acepta el SMMLV y al dueño con cualquier ingreso positivo', () => {
    expect(createEmpleadoBodySchema.safeParse({ nombre: 'Ana', salarioCop: SMMLV_2026 }).success).toBe(true);
    expect(createEmpleadoBodySchema.safeParse({ nombre: 'Dueño', tipo: 'dueno', salarioCop: 500_000 }).success).toBe(true);
  });

  it('salario integral exige ≥ 13 SMMLV y tipo empleado', () => {
    expect(
      createEmpleadoBodySchema.safeParse({ nombre: 'Gerente', salarioCop: SMMLV_2026 * 12, salarioIntegral: true }).success,
    ).toBe(false);
    expect(
      createEmpleadoBodySchema.safeParse({ nombre: 'Gerente', salarioCop: SMMLV_2026 * 13, salarioIntegral: true }).success,
    ).toBe(true);
    expect(empleadoSalaryIssues({ tipo: 'dueno', salarioCop: SMMLV_2026 * 20, salarioIntegral: true })).toHaveLength(1);
  });
});

describe('el SMMLV es el del año en Colombia al validar', () => {
  const emp = (salarioCop: number, salarioIntegral = false) =>
    createEmpleadoBodySchema.safeParse({ nombre: 'Ana', salarioCop, salarioIntegral }).success;

  it('cruza el 1 de enero sin recargar el módulo', () => {
    // 31-dic-2026 23:59 en Bogotá, ya 2027 en UTC.
    vi.useFakeTimers({ now: new Date('2027-01-01T04:59:00Z') });
    expect(emp(SMMLV_2026)).toBe(true);
    vi.setSystemTime(new Date('2027-01-01T05:00:00Z'));
    expect(emp(SMMLV_2026)).toBe(false);
    expect(emp(1_927_746)).toBe(true);
    expect(emp(13 * SMMLV_2026, true)).toBe(false);
    expect(emp(13 * 1_927_746, true)).toBe(true);
  });

  it('sin SMMLV expedido informa el motivo en vez de lanzar', () => {
    expect(empleadoSalaryIssues({ tipo: 'empleado', salarioCop: 5_000_000 }, '2031-02-01')).toEqual([
      expect.stringMatching(/2031/),
    ]);
    expect(empleadoSalaryIssues({ tipo: 'dueno', salarioCop: 5_000_000 }, '2031-02-01')).toEqual([]);
  });
});
