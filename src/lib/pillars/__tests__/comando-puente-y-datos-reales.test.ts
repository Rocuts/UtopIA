// ratios-kpis-13 — Puente P&L de Indicadores sin doble conteo.
// ratios-kpis-06 — Con datos reales no se muestran gráficos ni series del
// ejemplo; el ejemplo sólo se abre a pedido y dice que lo es.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';

vi.mock('echarts-for-react/lib/core', () => ({ default: () => null }));
vi.mock('@/lib/charts/setup', () => ({ echarts: { registerTheme: () => undefined } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/context/LanguageContext', () => ({ useLanguage: () => ({ language: 'es' }) }));

import { buildPnlBridge } from '../pnl-bridge';
import { aggregatePillars } from '../service';
import { makePnlSnapshot } from './_fixtures';
import { PillarsCommandCenter } from '@/components/workspace/pillars/PillarsCommandCenter';

describe('ratios-kpis-13 — puente P&L', () => {
  it('bloques disjuntos que cierran al centavo contra la utilidad neta', () => {
    const b = buildPnlBridge(makePnlSnapshot())!;
    expect(b).not.toBeNull();
    // IW4: la barra inicial son los ingresos operacionales (41 − 4175); el 42
    // va aparte, debajo de la operación.
    expect(b.ingresos).toBe(1_920_000_000);
    expect(b.otrosIngresos).toBe(200_000_000);
    expect(b.costos).toBe(1_200_000_000); // 6 + 7
    expect(b.gastosOperacionales).toBe(450_000_000); // 51 + 52
    expect(b.gastosFinancieros).toBe(30_000_000); // 53 una sola vez
    expect(b.impuestos).toBe(95_000_000); // grupo 54, no el saldo del pasivo 24 (135M)
    expect(
      b.ingresos + (b.otrosIngresos ?? 0) - b.costos - b.gastosOperacionales - b.gastosFinancieros - b.impuestos,
    ).toBe(b.utilidadNeta);
    expect(b.utilidadNeta).toBe(345_000_000);
  });

  it('si los bloques no cierran contra la utilidad neta, no se pinta (null)', () => {
    const snap = makePnlSnapshot();
    snap.controlTotals.utilidadNeta = 400_000_000;
    expect(buildPnlBridge(snap)).toBeNull();
  });
});

describe('ratios-kpis-06 — Indicadores con datos reales', () => {
  const pillars = aggregatePillars({ snapshot: makePnlSnapshot() });

  it('demo=false sin series ⇒ sólo las tablas: ni gráficos ni rastro del ejemplo', () => {
    const html = renderToStaticMarkup(createElement(PillarsCommandCenter, { demo: false, pillars }));
    expect(html).toContain('Rentabilidad');
    expect(html).not.toContain('chart-canvas-container');
    expect(html).not.toMatch(/ejemplo/i);
    expect(html).not.toMatch(/De los ingresos a la utilidad|Saldos de base/);
    // La proyección dice por qué no está, en lugar de dibujar una.
    expect(html).toContain('No hay proyección: el periodo no dice cuántos meses cubre.');
  });

  it('sin saldos: dice qué falta y no muestra ninguna cifra; el ejemplo se ofrece por su nombre', () => {
    const html = renderToStaticMarkup(createElement(PillarsCommandCenter, { demo: true, example: { pillars } }));
    const texto = html.replace(/<[^>]+>/g, ' ');
    expect(texto).toContain('Aún no hay saldos para calcular');
    expect(texto).toContain('Ver un ejemplo');
    expect(texto).not.toMatch(/\$\s?\d|\d%/);
    expect(html).not.toContain('<table');
  });

  it('si la lectura falla no afirma que falten saldos', () => {
    const html = renderToStaticMarkup(
      createElement(PillarsCommandCenter, { demo: true, example: { pillars }, loadFailed: true }),
    );
    expect(html).toContain('No se pudieron leer los saldos');
    expect(html).not.toContain('Aún no hay saldos');
  });
});
