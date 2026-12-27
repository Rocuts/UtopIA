// El 1 de enero de 2027 las pantallas Pyme no pueden aplicar cifras de 2026 a
// hechos de 2027 ni caerse por falta de la UVT oficial.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next/navigation', () => ({
  usePathname: () => '/workspace/pyme',
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/components/workspace/AreaFX', () => ({ AreaFX: () => null }));
vi.mock('@/hooks/pyme/useSyncStatus', () => ({
  useSyncStatus: () => ({ isOnline: true, pending: 0, syncing: false, label: () => 'ok' }),
}));
const summaryArgs = vi.fn();
vi.mock('@/components/workspace/pyme/usePymeData', () => ({
  usePymeBook: () => ({ book: { id: 'b1', name: 'Tienda' }, loading: false }),
  usePymeSummary: (_id: string, anio: number, mes: number) => {
    summaryArgs(anio, mes);
    return {
      loading: false,
      summary: { yearIngresos: 150_000_000, totals: { ingresos: 1, egresos: 0, margen: 1 } },
    };
  },
  usePymeDeadlines: () => ({ upcoming: [], loading: false }),
}));

vi.mock('@/context/LanguageContext', async () => {
  const { dict } = await import('@/lib/i18n/dictionaries');
  return { useLanguage: () => ({ language: 'es', setLanguage: vi.fn(), t: dict.es }) };
});

import { PymeHub } from '../PymeHub';
import { VIGENCIA_COPY, conAnio, motivosND } from '../vigencia-copy';
import { compararRegimenes } from '@/lib/tax/taxCalculator';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const enero2027 = () => vi.useFakeTimers({ now: new Date('2027-01-01T05:00:00Z') });

describe('PymeHub en 2027', () => {
  it('sin UVT oficial rotula N/D y no pinta el umbral de 2026', () => {
    enero2027();
    const html = renderToStaticMarkup(<PymeHub />);
    expect(html).toContain('Umbral de IVA 2027: N/D');
    expect(html).not.toContain('183.309');
    expect(html).not.toContain('todo en verde');
    expect(summaryArgs).toHaveBeenLastCalledWith(2027, 1);
  });

  it('con la UVT oficial declarada usa el umbral de 2027', () => {
    enero2027();
    vi.stubEnv('UTOPIA_UVT_OFICIAL', '2027=55673|Resolución de prueba');
    expect(renderToStaticMarkup(<PymeHub />)).toContain('Cobrar IVA desde');
  });

  it('el 31-dic a las 23:59 en Bogotá sigue siendo 2026', () => {
    vi.useFakeTimers({ now: new Date('2027-01-01T04:59:00Z') });
    const html = renderToStaticMarkup(<PymeHub />);
    expect(html).toContain('Cobrar IVA desde');
    expect(summaryArgs).toHaveBeenLastCalledWith(2026, 12);
  });
});

describe('textos de vigencia', () => {
  it('es y en tienen las mismas claves', () => {
    expect(Object.keys(VIGENCIA_COPY.en)).toEqual(Object.keys(VIGENCIA_COPY.es));
  });

  it('rotula el año de referencia y el año en curso', () => {
    expect(conAnio(VIGENCIA_COPY.es.rotulo, 2026, 2027)).toMatch(/gravable 2026\..*régimen de 2027/);
  });

  it('entrega el motivo del N/D en ambos idiomas', () => {
    const r = compararRegimenes(100_000_000, { anioGravable: 2027 });
    if (r.estado !== 'nd') throw new Error('se esperaba N/D');
    expect(motivosND(r, 'es').join(' ')).toMatch(/Ley 2646/);
    expect(motivosND(r, 'en').join(' ')).toMatch(/Law 2646/);
  });
});
