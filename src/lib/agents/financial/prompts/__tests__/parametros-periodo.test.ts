import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CompanyInfo } from '../../types';
import { buildLegalAuditorPrompt } from '../../audit/prompts/legal-auditor.prompt';
import { buildTaxAuditorPrompt } from '../../audit/prompts/tax-auditor.prompt';
import { buildFinancialModelerPrompt } from '../../feasibility/prompts/financial-modeler.prompt';
import { buildMarketAnalystPrompt } from '../../feasibility/prompts/market-analyst.prompt';
import { buildRiskAssessorPrompt } from '../../feasibility/prompts/risk-assessor.prompt';
import { buildGoingConcernPrompt } from '../../fiscal-opinion/prompts/going-concern.prompt';
import { buildMisstatementReviewerPrompt } from '../../fiscal-opinion/prompts/misstatement-reviewer.prompt';
import { buildOpinionDrafterPrompt } from '../../fiscal-opinion/prompts/opinion-drafter.prompt';
import { buildNiifImpactPrompt } from '../../tax-planning/prompts/niif-impact.prompt';
import { buildDcfModelerPrompt } from '../../valuation/prompts/dcf-modeler.prompt';
import { buildMarketComparablesPrompt } from '../../valuation/prompts/market-comparables.prompt';
import { buildValuationSynthesizerPrompt } from '../../valuation/prompts/valuation-synthesizer.prompt';
import { buildColombia2026Context } from '../colombia-2026-context';
import { anioDePeriodo, bloqueParametrosPeriodo, parametrosDePeriodo } from '../parametros-periodo';
import { buildStrategyDirectorPrompt } from '../strategy-director.prompt';

const empresa = (fiscalPeriod: string) =>
  ({ name: 'Demo SAS', nit: '900123456-7', entityType: 'SAS', sector: 'comercio', niifGroup: 2, fiscalPeriod }) as CompanyInfo;
const proyecto = { projectName: 'P', description: 'd', sector: 's' };

const POR_PERIODO: Array<[string, (periodo: string) => string]> = [
  ['contexto compartido', (p) => buildColombia2026Context('es', p)],
  ['tax-auditor', (p) => buildTaxAuditorPrompt(empresa(p), 'es')],
  ['legal-auditor', (p) => buildLegalAuditorPrompt(empresa(p), 'es')],
  ['strategy-director', (p) => buildStrategyDirectorPrompt(empresa(p), 'es')],
  ['niif-impact', (p) => buildNiifImpactPrompt(empresa(p), 'es')],
  ['going-concern', (p) => buildGoingConcernPrompt(empresa(p), 'es')],
  ['misstatement-reviewer', (p) => buildMisstatementReviewerPrompt(empresa(p), 'es')],
  ['opinion-drafter', (p) => buildOpinionDrafterPrompt(empresa(p), 'es')],
  ['dcf-modeler', (p) => buildDcfModelerPrompt(empresa(p), 'es')],
  ['market-comparables', (p) => buildMarketComparablesPrompt(empresa(p), 'es')],
  ['valuation-synthesizer', (p) => buildValuationSynthesizerPrompt(empresa(p), 'es')],
];

/** Quita las menciones rotuladas 2026: la prohibición del bloque y la lista del guardarraíl. */
const sinProhibicion = (s: string) =>
  s.replace(/- NEVER presentes la UVT 2026 .*\n/g, '').replace(/Referencias usables con seguridad en 2026:.*\n/g, '');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-15T15:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('anioDePeriodo', () => {
  it.each([
    ['2026', 2026], ['2026-12', 2026], ['202612', 2026], ['20261231', 2026], ['Q1 2027', 2027], ['31-dic-2025', 2025],
    ['current', null], ['', null], [null, null], [undefined, null], ['9999', null], ['120269', null],
  ])('%s → %s', (periodo, anio) => {
    expect(anioDePeriodo(periodo)).toBe(anio);
  });
});

describe('parametrosDePeriodo', () => {
  it('un informe de 2026 producido en 2027 conserva las cifras de 2026', () => {
    const p = parametrosDePeriodo('2026');
    expect([p.uvtCop, p.pesos(100), p.pesos(40_000), p.pesos(1090), p.sancionMinima, p.supuesto]).toEqual([
      '$52.374 COP', '$5.237.400', '$2.094.960.000', '$57.087.660', 524_000, false,
    ]);
    expect(bloqueParametrosPeriodo(p, 'es', { transicion: true })).toBe('');
  });

  it('2027: UVT N/D mientras sólo exista el proyecto; SMMLV expedido', () => {
    const p = parametrosDePeriodo('2027');
    expect([p.uvt, p.sancionMinima, p.smmlv]).toEqual([null, null, 1_927_746]);
    expect(p.pesos(100)).toMatch(/^N\/D/);
    expect(bloqueParametrosPeriodo(p, 'es', { transicion: true })).toContain('Ley 2646 de 2026');
  });

  it('2027: usa la UVT que el operador declare con su norma', () => {
    vi.stubEnv('UTOPIA_UVT_OFICIAL', '2027=55673|Resolución DIAN 000999 del 30-dic-2026');
    const p = parametrosDePeriodo('2027');
    expect([p.uvt, p.pesos(100)]).toEqual([55_673, '$5.567.300']);
    expect(bloqueParametrosPeriodo(p, 'es')).toContain('Resolución DIAN 000999');
  });

  it('2025: su propia UVT y ningún SMMLV prestado de 2026', () => {
    const p = parametrosDePeriodo('2025-12');
    expect([p.uvt, p.smmlv]).toEqual([49_799, null]);
  });

  it('sin año en el periodo asume el año en curso en Colombia y lo dice', () => {
    const p = parametrosDePeriodo('current');
    expect([p.anio, p.supuesto]).toEqual([2027, true]);
    expect(bloqueParametrosPeriodo(p, 'es')).toMatch(/supuesto: el periodo reportado no trae año/);
    expect(parametrosDePeriodo('current', new Date('2027-01-01T04:00:00Z')).anio).toBe(2026);
  });
});

describe('prompts producidos en enero de 2027', () => {
  it.each(POR_PERIODO)('%s: periodo 2026 → UVT $52.374, sin bloque adicional', (_n, build) => {
    const s = build('2026');
    expect(s).toMatch(/\$52\.374|\$57\.087\.660/);
    expect(s).not.toContain('<parametros_del_periodo>');
  });

  it.each(POR_PERIODO)('%s: periodo 2027 → UVT N/D y ninguna cifra de 2026 como propia', (_n, build) => {
    const s = build('2027');
    expect(s).toContain('El análisis corresponde al año gravable 2027');
    expect(s).toMatch(/UVT 2027[:* ]+=? ?N\/D/);
    expect(s).toContain('Ley 2646 de 2026');
    expect(sinProhibicion(s)).not.toMatch(/52\.374|57\.087\.660|524\.000/);
  });

  it.each(POR_PERIODO)('%s: periodo 2025 → UVT $49.799', (_n, build) => {
    const s = build('2025');
    expect(s).toContain('$49.799');
    expect(sinProhibicion(s)).not.toMatch(/52\.374|57\.087\.660|524\.000/);
  });

  it('feasibility toma el año 1 del proyecto y, sin él, el año de la evaluación', () => {
    for (const build of [buildFinancialModelerPrompt, buildMarketAnalystPrompt, buildRiskAssessorPrompt]) {
      for (const p of [build({ ...proyecto, startYear: 2027 }, 'es'), build(proyecto, 'es')]) {
        expect(p).toMatch(/UVT 2027 = N\/D/);
        expect(p).toContain('SMMLV 2027 = $1.927.746');
        expect(sinProhibicion(p)).not.toMatch(/52\.374|1\.750\.905/);
      }
      expect(build({ ...proyecto, startYear: 2026 }, 'es')).toContain('UVT 2026 = $52.374');
    }
    expect(buildMarketAnalystPrompt(proyecto, 'es')).toContain('micro <= 23.563 UVT;');
  });
});
