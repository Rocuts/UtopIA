// El asistente genérico prometía un «pipeline» y abría un chat. Se comprueba la
// solicitud contra los esquemas reales de cada ruta y que un informe cortado
// nunca se tome por terminado.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import {
  businessValuationRequestSchema,
  feasibilityStudyRequestSchema,
  taxPlanningRequestSchema,
  taxReconciliationRequestSchema,
  transferPricingRequestSchema,
} from '@/lib/validation/schemas';
import type { GenericChatCaseType, GenericChatIntake } from '../intakeMessage';
import {
  IntakePipelineError,
  buildIntakePipeline,
  pipelineProgressText,
  runIntakePipeline,
} from '../intakePipeline';

const intake = (caseType: GenericChatCaseType, extra: Partial<GenericChatIntake> = {}): GenericChatIntake => ({
  caseType,
  company: { name: 'Empresa Ejemplo S.A.S.', nit: '900.123.456-7', entityType: 'SAS', sector: 'Comercio', city: '' },
  period: '2025',
  specialInstructions: 'Comparar con el sector.',
  ...extra,
});
const DOC = { rawText: '1105 CAJA 100', unidad: null };

afterEach(() => vi.unstubAllGlobals());

describe('buildIntakePipeline', () => {
  const rutas: Array<[GenericChatCaseType, string, z.ZodTypeAny]> = [
    ['tax_planning', '/api/tax-planning', taxPlanningRequestSchema],
    ['transfer_pricing', '/api/transfer-pricing', transferPricingRequestSchema],
    ['business_valuation', '/api/business-valuation', businessValuationRequestSchema],
    ['tax_reconciliation', '/api/tax-reconciliation', taxReconciliationRequestSchema],
    ['feasibility_study', '/api/feasibility-study', feasibilityStudyRequestSchema],
  ];

  it.each(rutas)('%s cumple el esquema de %s', (caseType, endpoint, schema) => {
    const pipeline = buildIntakePipeline(intake(caseType), DOC, 'es');
    expect(pipeline?.endpoint).toBe(endpoint);
    const parsed = schema.safeParse(JSON.parse(JSON.stringify(pipeline?.body)));
    expect(parsed.error?.issues ?? []).toEqual([]);
    expect(JSON.stringify(pipeline?.body)).toContain('1105 CAJA 100');
  });

  it('sin documento no se inventa un informe', () => {
    for (const caseType of ['tax_planning', 'transfer_pricing', 'business_valuation', 'tax_reconciliation'] as const) {
      expect(buildIntakePipeline(intake(caseType), { rawText: null, unidad: null }, 'es')).toBeNull();
      expect(buildIntakePipeline(intake(caseType), { rawText: '   ', unidad: null }, 'es')).toBeNull();
    }
  });

  it('la factibilidad admite la descripción escrita, pero exige sector', () => {
    const sinDoc = { rawText: null, unidad: null };
    expect(buildIntakePipeline(intake('feasibility_study'), sinDoc, 'es')?.body.projectData).toBe('Comparar con el sector.');
    expect(buildIntakePipeline(intake('feasibility_study', { specialInstructions: ' ' }), sinDoc, 'es')).toBeNull();
    const sinSector = intake('feasibility_study');
    sinSector.company.sector = '';
    expect(buildIntakePipeline(sinSector, DOC, 'es')).toBeNull();
  });

  it('el dictamen fiscal no se genera desde un documento', () => {
    expect(buildIntakePipeline(intake('fiscal_audit_opinion'), DOC, 'es')).toBeNull();
  });

  it('la unidad confirmada llega al análisis y caben las instrucciones más largas', () => {
    const pipeline = buildIntakePipeline(
      intake('tax_planning', { specialInstructions: 'x'.repeat(1000) }),
      { rawText: 'DOC', unidad: 'miles' },
      'es',
    );
    expect(pipeline?.body.instructions).toContain('miles de pesos');
    expect(taxPlanningRequestSchema.safeParse(pipeline?.body).success).toBe(true);
  });
});

describe('runIntakePipeline', () => {
  const pipeline = { endpoint: '/api/tax-planning', body: {} };
  const responder = (body: string, init: ResponseInit = {}) =>
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, init)));
  const correr = (onProgress = vi.fn()) =>
    runIntakePipeline(pipeline, { signal: new AbortController().signal, onProgress });

  it('entrega el informe y el avance', async () => {
    responder(
      'event: progress\ndata: {"type":"stage_start","stage":1,"label":"Optimizador"}\n\n' +
        'event: result\ndata: {"consolidatedReport":"# Informe"}\n\n',
    );
    const onProgress = vi.fn();
    await expect(correr(onProgress)).resolves.toBe('# Informe');
    expect(onProgress).toHaveBeenCalledWith('Optimizador');
  });

  it('un stream cortado es un error, no un informe vacío', async () => {
    responder('event: progress\ndata: {"type":"stage_start","stage":1,"label":"Optimizador"}\n\n');
    await expect(correr()).rejects.toMatchObject({ name: 'AbortError' });
    responder('event: result\ndata: {"consolidatedReport":""}\n\n');
    await expect(correr()).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('muestra el motivo que da el servidor y no el de otros fallos', async () => {
    responder(JSON.stringify({ error: 'No hay UVT registrada para 2027.' }), { status: 422 });
    await expect(correr()).rejects.toEqual(new IntakePipelineError('No hay UVT registrada para 2027.'));
    responder('event: error\ndata: {"error":"x","detail":"Límite alcanzado"}\n\n');
    await expect(correr()).rejects.toBeInstanceOf(IntakePipelineError);
    responder('fallo', { status: 500 });
    await expect(correr()).rejects.toThrow('HTTP 500');
  });

  it('lee el avance de las dos formas de evento', () => {
    expect(pipelineProgressText({ type: 'agent_start', agent: 'dcf', name: 'Modelador DCF' })).toBe('Modelador DCF');
    expect(pipelineProgressText({ type: 'synthesizing' })).toBeNull();
  });
});
