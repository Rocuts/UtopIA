// Cifras fiscales del Análisis fiscal: una eficiencia null es N/D (es) / N/A
// (en) con su motivo, en tinta neutra y sin ícono. Sin rama propia, null se
// pintaba como "Baja" en rojo.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import { dict } from '@/lib/i18n/dictionaries';
import type { CcvModuleResult } from '@/lib/agents/financial/escudo-survival/fiscal-agent';
import { CcvSection } from '../FiscalReport';

function result(eficienciaFiscal: CcvModuleResult['data']['eficienciaFiscal']): CcvModuleResult {
  return {
    markdown: '',
    warnings: [],
    data: {
      f01: '-500000', f02: '0', f03: '0', f04: '0', f05: '0', f06: '0', f07: '0', f08: '0',
      f09Pct: 0,
      f10Pct: 0,
      alertaTasaMinima: { aplica: null, f09Actual: 0, brechaPp: null, impuestoAdicionalEstimado: null, norma: 'Art. 240 par. 6 E.T.' },
      eficienciaFiscal,
    },
  };
}

function render(language: 'es' | 'en', eficiencia: CcvModuleResult['data']['eficienciaFiscal']): string {
  const t = dict[language].elite.areas.escudo.fiscalAgent.cards.ccv;
  return renderToStaticMarkup(<CcvSection data={result(eficiencia)} t={t} language={language} />);
}

/** El valor de la eficiencia, con sus clases. */
function badge(html: string): string {
  const spans = html.match(/<span data-testid="eficiencia-fiscal"[^>]*>[\s\S]*?<\/span>/g) ?? [];
  expect(spans).toHaveLength(1);
  return spans.join('');
}

/** Un N/D no se parece a ninguna clase: color neutro y sin ícono. */
function expectNeutral(b: string) {
  expect(b).toContain('text-n-800');
  expect(b).not.toMatch(/text-(danger|warning|success)/);
  expect(b).not.toContain('<svg');
}

describe('CcvSection — eficiencia fiscal N/D', () => {
  it('es: null se muestra N/D, neutro, sin ícono y con su motivo', () => {
    const html = render('es', null);
    const b = badge(html);
    expect(b).toContain('N/D');
    expect(b).not.toMatch(/Baja|Media|Alta/);
    expectNeutral(b);
    expect(html).toContain('No determinable: el impuesto de referencia (F02) no es positivo');
  });

  it('en: null se muestra N/A, neutro, sin ícono y con su motivo', () => {
    const html = render('en', null);
    const b = badge(html);
    expect(b).toContain('N/A');
    expect(b).not.toContain('N/D');
    expect(b).not.toMatch(/Low|Medium|High/);
    expectNeutral(b);
    expect(html).toContain('Not determinable: the reference tax (F02) is not positive');
  });

  it.each([
    ['alta', 'Alta', 'text-success'],
    ['media', 'Media', 'text-warning'],
    ['baja', 'Baja', 'text-danger'],
  ] as const)('una clase determinada (%s) dice su nombre, sólo ése, y sin motivo N/D', (clase, etiqueta, color) => {
    const html = render('es', clase);
    const b = badge(html);
    expect(b.replace(/<[^>]+>/g, '')).toBe(etiqueta);
    expect(b).toContain(color);
    expect(b).not.toContain('N/D');
    expect(html).not.toContain('No determinable');
  });
});
