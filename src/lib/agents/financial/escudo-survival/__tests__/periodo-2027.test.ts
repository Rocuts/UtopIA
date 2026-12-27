// El Escudo con balances de 2026 y de 2027, corrido en enero de 2027: la UVT es
// la del año del balance y, sin resolución oficial, queda N/D.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const llm = vi.hoisted(() => ({}) as Record<string, unknown>);
const system = vi.hoisted(() => ({}) as Record<string, string>);
vi.mock('@/lib/agents/financial/agents/runtime', () => ({
  callFinancialAgent: vi.fn(async (o: { agentName: string; system: string }) => {
    system[o.agentName] = o.system;
    return { json: structuredClone(llm[o.agentName]), meta: {} };
  }),
}));

import { orchestrateEscudoSurvival } from '../orchestrator';
import { MOTOR_NORMATIVO_CATALOG } from '../normative';
import { validateNormativeResponse } from '../normative/validators/normative.validator';
import { buildFiscalAgentHeader } from '../fiscal-agent/prompts/fiscal-agent.prompt';
import type { EscudoSurvivalReport } from '../types';
import { parseTrialBalanceCSV, preprocessTrialBalance } from '@/lib/preprocessing/trial-balance';
import { validateSurvivalReport } from '../validators/survival-validators';

const csv = (anio: number) => `codigo,nombre,nivel,transaccional,Saldo ${anio}
110505,Caja general,Auxiliar,1,18000000
111005,Bancos cuenta corriente,Auxiliar,1,187000000
130505,Clientes nacionales,Auxiliar,1,260000000
135515,Retencion en la fuente,Auxiliar,1,20000000
143505,Mercancias no fabricadas por la empresa,Auxiliar,1,165000000
220505,Proveedores nacionales,Auxiliar,1,310000000
240805,Impuesto sobre las ventas por pagar,Auxiliar,1,44000000
240405,Impuesto de renta y complementarios,Auxiliar,1,30000000
310505,Capital suscrito y pagado,Auxiliar,1,150000000
330505,Reserva legal,Auxiliar,1,26000000
360505,Utilidad o perdida del ejercicio,Auxiliar,1,70000000
370505,Resultados de ejercicios anteriores,Auxiliar,1,20000000
413550,Comercio al por mayor y al por menor,Auxiliar,1,1240000000
613550,Costo de venta de mercancias,Auxiliar,1,760000000
510506,Sueldos de personal administrativo,Auxiliar,1,158000000
529505,Gastos de venta comisiones,Auxiliar,1,222000000
540505,Impuesto de renta y complementarios,Auxiliar,1,30000000
`;
const esc = { ahorroSocio: 0, impuestoSocio: 887_351, netoSocio: 62_112_649, fortPatrimonio: null };
const tetMd = (uvt: string) => `## TET\nArt. 240 E.T. tarifa general 35%. ${uvt}`;

function respuestas(uvt: string) {
  Object.assign(llm, {
    'escudo-survival-tet': { markdown: tetMd(uvt), warnings: [], data: { tet: 0.3, ttd: null, nivelAlerta: 'amarillo', impuestoProyectado: 30_000_000, uai: 100_000_000, sugerenciasOptimizacion: [] } },
    'escudo-survival-retention': { markdown: 'retenciones 1355', warnings: [], data: { retencionesAcumuladas: 20_000_000, impuestoProyectado: 35_000_000, saldoAFavorProyectado: null, acciones: [] } },
    'escudo-survival-antidian': { markdown: 'Art. 771-5 §1 E.T.', warnings: [], data: { pagosEfectivoTotal: null, pagosNoDeduciblesIndividuales: [], excesoNoDeducibleGeneral: null, crucesExogenaSospechosos: [], mayorImpuestoEstimado: null } },
    'escudo-survival-reserve': { markdown: 'reserva', warnings: [], data: { utilidadNeta: 70_000_000, reservaSugerida: 7_000_000, pctUtilidad: 0.1, cuentaSugerida: '11', reservaLegalActual: null, gapReservaLegal: null } },
    'escudo-survival-dividend': { markdown: 'Art. 242 E.T.', warnings: [], data: { utilidadDistribuible: 63_000_000, escenarios: { distribuirTotal: esc, capitalizarTotal: esc, hibrido50_50: esc }, recomendacion: 'Distribuir con cautela segun la caja.', norma: 'Art. 242 E.T.' } },
    'escudo-survival-synth': { markdown: 'Dictamen. Requiere validación de revisor fiscal.', topRecommendations: [{ orden: 1, titulo: 'x', impacto: 1, norma: 'Art. 240 E.T.' }] },
  });
}

const correr = (anio: number, uvt: string) => {
  respuestas(uvt);
  return orchestrateEscudoSurvival({ rawData: csv(anio), company: { nit: '901714014-6' } });
};
const check = (r: EscudoSurvivalReport, anio: number, capa: 'logicaNegocio' | 'defensaTributaria' | 'aritmetica', name: string) =>
  validateSurvivalReport(r, preprocessTrialBalance(parseTrialBalanceCSV(csv(anio)))).layers[capa].checks.find((c) => c.name === name)!;
const uvtCheck = (r: EscudoSurvivalReport, anio: number) => check(r, anio, 'defensaTributaria', 'uvt_correcta_2026');

beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-15T15:00:00Z') }); });
afterAll(() => { vi.useRealTimers(); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('balance de 2026 analizado en 2027', () => {
  it('conserva la UVT 2026 en metadatos, prompts y validador', async () => {
    const r = await correr(2026, 'UVT 2026 $52.374.');
    expect(r.metadata.uvt).toBe(52_374);
    expect(system['escudo-survival-antidian']).toContain('excesoUvt = (monto - 5237400) / 52374');
    expect(system['escudo-survival-dividend']).toContain('(porcionNoGravada - 57.087.660) x 0.15');
    expect(uvtCheck(r, 2026).passed).toBe(true);
    expect(r.dividendOptimizer.data.escenarios.distribuirTotal.impuestoSocio).toBe(887_351);
    expect(r.dividendOptimizer.warnings.join(' ')).toMatch(/Si la distribución ocurre en 2027/);
  });

  it('sigue exigiendo citar $52.374', async () => {
    const r = await correr(2026, 'Sin cifra.');
    expect(uvtCheck(r, 2026)).toMatchObject({ passed: false, severity: 'error' });
  });
});

describe('balance de 2027 sin UVT oficial', () => {
  it('no exige $52.374 y advierte si aparece como cifra del periodo', async () => {
    const limpio = await correr(2027, 'UVT 2027 N/D.');
    expect(limpio.metadata.uvt).toBeNull();
    expect(uvtCheck(limpio, 2027).passed).toBe(true);
    expect(limpio.validation?.errors.filter((e) => /uvt_correcta/.test(e))).toEqual([]);
    const mezclado = await correr(2027, 'UVT 2027 $52.374.');
    expect(uvtCheck(mezclado, 2027)).toMatchObject({ passed: false, severity: 'warning' });
  });

  it('el proyecto de resolución tampoco vale como UVT 2027', async () => {
    const r = await correr(2027, 'UVT 2027 N/D.');
    expect(Object.values(system).join('\n')).not.toMatch(/UVT 2027 = \$55\.673/);
    expect(system['escudo-survival-antidian']).toContain('deja el array vacio');
    r.antiDian.data.pagosEfectivoTotal = 900_000_000;
    expect(check(r, 2027, 'logicaNegocio', 'bancarizacion_violada_listada').detail).toMatch(/N\/D/);
  });

  it('el impuesto del socio queda N/D (null), no $0 ni la regla de 2026', async () => {
    const r = await correr(2027, 'UVT 2027 N/D.');
    for (const e of Object.values(r.dividendOptimizer.data.escenarios)) {
      expect([e.impuestoSocio, e.netoSocio]).toEqual([null, null]);
    }
    expect(r.dividendOptimizer.warnings.join(' ')).toMatch(/Impuesto del socio N\/D/);
    expect(check(r, 2027, 'aritmetica', 'dividend_capitalizar_tributa_como_distribuir').passed).toBe(true);
  });

  it('con la UVT oficial declarada, la exige; el dividendo sigue N/D por la reforma', async () => {
    vi.stubEnv('UTOPIA_UVT_OFICIAL', '2027=55673|Resolución DIAN 000999 del 30-dic-2026');
    const r = await correr(2027, 'UVT 2027 $55.673.');
    expect(r.metadata.uvt).toBe(55_673);
    expect(uvtCheck(r, 2027).passed).toBe(true);
    expect(uvtCheck(await correr(2027, 'sin cifra'), 2027)).toMatchObject({ passed: false, severity: 'error' });
    expect(r.dividendOptimizer.data.escenarios.distribuirTotal.impuestoSocio).toBeNull();
  });
});

describe('balance de 2025', () => {
  it('su UVT $49.799 no se reporta como ajena', async () => {
    expect(uvtCheck(await correr(2025, 'UVT 2025 $49.799.'), 2025).passed).toBe(true);
  });
});

describe('Agente Fiscal — encabezado 2027', () => {
  it('topes en N/D y el bloque del periodo al final', () => {
    const h = buildFiscalAgentHeader({ language: 'es', fiscalPeriod: '2027' });
    expect(h).toContain('UVT 2027 = N/D');
    expect(h).not.toMatch(/\$5\.237\.400 COP \(Art\. 771-5 par\. 2/);
    expect(buildFiscalAgentHeader({ language: 'es', fiscalPeriod: '2026' })).toContain('UVT 2026 = $52.374 COP');
  });

  it('las normas que el bloque pone delante del modelo están en el catálogo', () => {
    vi.stubEnv('UTOPIA_UVT_OFICIAL', '2027=55673|Resolución DIAN 000999 del 30-dic-2026');
    const h = buildFiscalAgentHeader({ language: 'es', fiscalPeriod: '2027' });
    const constantes = h.slice(h.indexOf('CONSTANTES OPERATIVAS 2026:'), h.indexOf('FORMATO DE SALIDA:'));
    const bloque = h.slice(h.indexOf('<parametros_del_periodo>'));
    expect(constantes).toContain('UVT 2027 = $55.673 COP');
    const fuera = validateNormativeResponse(constantes + bloque, MOTOR_NORMATIVO_CATALOG).citations
      .filter((c) => c.veredicto === 'bloqueo')
      .map((c) => c.citation.normalized);
    expect(fuera).toEqual([]);
  });
});
