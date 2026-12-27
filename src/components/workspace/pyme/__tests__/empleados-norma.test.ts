// Mis Empleados y módulo Pyme: las cifras y los textos siguen al año del periodo.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dict } from '@/lib/i18n/dictionaries';
import { costoEmpleado } from '@/lib/payroll/prestaciones';
import { cifrasDelAnio, conTextosDelAnio, costoEquipoEnAnio } from '../empleados-norma';
import { estado114Text, salarioIntegralInvalido, salarioIntegralMinimoCop } from '../empleados-display';
import { CifrasLaboralesPanel } from '../CifrasLaboralesPanel';

vi.mock('@/context/LanguageContext', () => ({ useLanguage: () => ({ language: 'es' }) }));

const cop = (n: number) => `$${Math.round(n)}`;

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

describe('textos por año', () => {
  it('2026 conserva el diccionario; 2027 cambia el umbral a 3 SMMLV', () => {
    for (const idioma of ['es', 'en'] as const) {
      const base = dict[idioma].pyme.empleados;
      expect(conTextosDelAnio(base, idioma, 2026).employerHelp).toBe(base.employerHelp);
      const t = conTextosDelAnio(base, idioma, 2027);
      expect(t.employerHelp).toMatch(/2646/);
      expect(t.employerHelp).not.toMatch(/\b10 /);
    }
  });

  it('exoneración parcial y sin ahorro tienen texto propio', () => {
    const t = conTextosDelAnio(dict.es.pyme.empleados, 'es', 2027);
    expect(estado114Text('parcial', 0, t, cop)).toBe(t.estadoParcial);
    expect(estado114Text('sin_confirmar', 0, t, cop)).toBe(t.estadoSinAhorro);
    expect(estado114Text('sin_confirmar', 100, t, cop)).toContain('$100');
  });
});

describe('cifras por año', () => {
  it('2027 y año sin norma', () => {
    expect(cifrasDelAnio(2027)).toMatchObject({
      smmlv: 1_927_746, auxilio: 294_254, topeAuxilio: 3_855_492,
      topeExoneracion: 5_783_238, integralMinimo: 25_060_698,
    });
    expect(cifrasDelAnio(2028)).toBeNull();
  });

  it('salario integral: el mínimo es el del año', () => {
    expect(salarioIntegralInvalido('empleado', 23_000_000, true, '2026-12-31')).toBe(false);
    expect(salarioIntegralInvalido('empleado', 23_000_000, true, '2027-01-01')).toBe(true);
    expect(salarioIntegralMinimoCop('2028-01-01')).toBeNull();
    expect(salarioIntegralInvalido('empleado', 90_000_000, true, '2028-01-01')).toBe(true);
  });

  it('proyecta el equipo subiendo al mínimo legal los salarios que quedan por debajo', () => {
    const equipo = [
      { tipo: 'empleado' as const, salarioCop: 1_750_905, arlClase: 1 },
      { tipo: 'dueno' as const, salarioCop: 9_000_000, arlClase: null },
    ];
    expect(costoEquipoEnAnio(equipo, 2027, true)).toBeCloseTo(
      costoEmpleado(1_927_746, 1, { empleadorBeneficiario114_1: true, fecha: '2027-01-01' })
        .totalMensualCop, 2,
    );
    expect(costoEquipoEnAnio([equipo[1]], 2027, true)).toBeNull();
  });
});

describe('pantallas', () => {
  const panel = () =>
    renderToStaticMarkup(createElement(CifrasLaboralesPanel, { personas: [], empleador114_1: null }));

  it('el panel muestra el año en curso y anuncia el dominical del 100 %', () => {
    vi.setSystemTime(new Date('2026-12-27T15:00:00Z'));
    expect(panel()).toContain('$1.750.905');
    vi.setSystemTime(new Date('2027-01-02T15:00:00Z'));
    const html = panel();
    expect(html).toContain('$1.927.746');
    expect(html).toContain('Decreto 1985 de 2026');
    expect(html).toMatch(/90 % al 100 %/);
    vi.setSystemTime(new Date('2027-07-02T15:00:00Z'));
    expect(panel()).not.toMatch(/90 % al 100 %/);
  });

  it('las pantallas del módulo Pyme siguen al periodo', async () => {
    const m = {
      ...(await import('@/modules/pyme/components/Cifras2026')),
      ...(await import('@/modules/pyme/components/LiquidarMes')),
      ...(await import('@/modules/pyme/components/LiquidarContrato')),
      ...(await import('@/modules/pyme/components/Prestaciones')),
      ...(await import('@/modules/pyme/components/MiEquipoNomina')),
    };
    const ver = (C: (p: { go: () => void }) => React.ReactNode) =>
      renderToStaticMarkup(createElement(C, { go: () => {} }));

    vi.setSystemTime(new Date('2026-12-27T15:00:00Z'));
    expect(ver(m.Cifras2026)).toContain('Las cifras del 2026');
    expect(ver(m.MiEquipoNomina)).toContain('$2.715.573');

    vi.setSystemTime(new Date('2027-01-15T15:00:00Z'));
    const cifras = ver(m.Cifras2026);
    expect(cifras).toContain('Las cifras del 2027');
    expect(cifras).toContain('$2.222.000');
    expect(cifras).toMatch(/N\/D/); // UVT 2027 en proyecto
    expect(ver(m.LiquidarMes)).toContain('$2.067.780');
    expect(ver(m.MiEquipoNomina)).toContain('$3.013.379');
    expect(ver(m.Prestaciones)).toContain('$472.877');
    expect(ver(m.LiquidarContrato)).toContain('UVT de 2027');

    // Un año todavía sin norma no rompe la pantalla ni inventa cifras.
    vi.setSystemTime(new Date('2028-01-15T15:00:00Z'));
    expect(ver(m.Cifras2026)).toContain('Las cifras del 2027');
  });
});
