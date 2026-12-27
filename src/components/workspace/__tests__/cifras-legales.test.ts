import { afterEach, describe, expect, it, vi } from 'vitest';
import { cifrasLegales } from '../cifras-legales';

afterEach(() => vi.useRealTimers());

describe('cifrasLegales', () => {
  it('2026: valores expedidos con su norma', () => {
    const [smmlv, auxilio, uvt] = cifrasLegales('es', 2026);
    expect(smmlv).toMatchObject({ valor: '$ 1.750.905', nombre: 'Salario mínimo 2026' });
    expect(auxilio!.valor).toBe('$ 249.095');
    expect(uvt).toMatchObject({ valor: '$ 52.374' });
    expect(uvt!.detalle).toMatch(/000238.*Expedido$/);
  });

  it('el 1-ene-2027 cambia solo y rotula la UVT como proyecto', () => {
    vi.useFakeTimers({ now: new Date('2027-01-01T05:00:00Z') });
    const [smmlv, , uvt] = cifrasLegales('es');
    expect(smmlv!.valor).toBe('$ 1.927.746');
    expect(smmlv!.detalle).toMatch(/Decreto 1985 de 2026.*fuentes secundarias/);
    expect(uvt!.detalle).toMatch(/Proyecto, no se usa para liquidar/);
    expect(cifrasLegales('en')[2]!.detalle).toMatch(/Draft/);
  });

  it('un año sin norma es N/D, no la cifra anterior', () => {
    expect(cifrasLegales('es', 2030).every((c) => c.valor === null)).toBe(true);
  });
});
