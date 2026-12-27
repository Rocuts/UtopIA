// Auditoría 2026-09 (tributario-calc-11, integración IW5b). El hook no aceptaba
// icaRate ni tipoContribuyente y no exponía ordinarioDisponible /
// ordinarioMotivoND / ordinarioBaseLegal: la UI no podía mostrar N/D ni rotular
// la tarifa de renta aplicada (Art. 241 PN / Art. 240 PJ).
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import * as fs from 'node:fs';
import path from 'node:path';

import { useTaxCalculator, type UseTaxCalculatorOptions, type UseTaxCalculatorReturn } from '../useTaxCalculator';

function Probe({ annual, opts }: { annual: number; opts: UseTaxCalculatorOptions }) {
  const r = useTaxCalculator(annual, opts);
  return <pre>{JSON.stringify(r)}</pre>;
}

/** Renderiza el hook y devuelve su resultado serializado. */
function run(annual: number, opts: UseTaxCalculatorOptions): UseTaxCalculatorReturn {
  const html = renderToStaticMarkup(<Probe annual={annual} opts={opts} />);
  const json = html
    .replace(/^<pre>|<\/pre>$/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
  return JSON.parse(json) as UseTaxCalculatorReturn;
}

afterEach(() => vi.useRealTimers());

describe('useTaxCalculator', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-27T15:00:00Z') });
  });

  it('sin margen ni ICA la cifra ordinaria no está disponible y trae el motivo', () => {
    const r = run(120_000_000, { group: 'tiendas' });
    expect(r.ordinarioDisponible).toBe(false);
    expect(r.ordinarioMotivoND).toMatch(/margen de utilidad/);
    expect(r.ordinarioMotivoND).toMatch(/ICA/);
    expect(r.recommended).toBeNull();
  });

  it('reenvía icaRate, margin y tipoContribuyente al calculador', () => {
    const pn = run(120_000_000, { group: 'tiendas', margin: 0.2, icaRate: 0.00966 });
    expect(pn.ordinarioDisponible).toBe(true);
    expect(pn.ordinarioMotivoND).toBeNull();
    expect(pn.ordinarioBaseLegal).toMatch(/Art\. 241/);

    const pj = run(120_000_000, {
      group: 'tiendas',
      margin: 0.2,
      icaRate: 0.00966,
      tipoContribuyente: 'persona_juridica',
    });
    expect(pj.ordinarioBaseLegal).toMatch(/Art\. 240/);
    expect(pj.ordinario).toBeGreaterThan(pn.ordinario!);
  });

  it('la docstring no llama «tope» del SIMPLE al umbral de IVA de 3.500 UVT', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/hooks/useTaxCalculator.ts'), 'utf8');
    expect(src).not.toMatch(/183\.309\.000 de tope/);
    expect(src).not.toMatch(/rst ≈ 1\.842\.250/);
  });
});

describe('useTaxCalculator — año en curso en Colombia', () => {
  const opts = { group: 'tiendas', margin: 0.2, icaRate: 0.00966 } as const;

  it('el 1-ene-2027 no liquida con las reglas de 2026: N/D con motivo y sin cifras', () => {
    vi.useFakeTimers({ now: new Date('2027-01-01T05:00:00Z') });
    const r = run(120_000_000, opts);
    expect(r).toMatchObject({
      estado: 'nd',
      anioGravable: 2027,
      rst: null,
      ordinario: null,
      savings: null,
      semaforo: null,
      recommended: null,
      comparable: false,
    });
    expect(r.motivo).toMatch(/Ley 2646 de 2026/);
    expect(r.avisos.length).toBeGreaterThan(0);
  });

  it('2026 sigue disponible en 2027 si se pide el año', () => {
    vi.useFakeTimers({ now: new Date('2027-03-01T15:00:00Z') });
    const r = run(120_000_000, { ...opts, anioGravable: 2026 });
    expect(r.estado).toBe('liquidado');
    expect(r.rst).toBeGreaterThan(0);
  });

  it('a las 23:59 del 31-dic en Bogotá todavía es 2026', () => {
    vi.useFakeTimers({ now: new Date('2027-01-01T04:59:00Z') });
    expect(run(120_000_000, opts).anioGravable).toBe(2026);
  });
});
