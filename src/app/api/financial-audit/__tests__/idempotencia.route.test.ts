// ---------------------------------------------------------------------------
// Idempotencia de /financial-audit y /financial-quality por `reportRef`
// ---------------------------------------------------------------------------
// Reintentar corría otra vez los agentes (costo doble y otro veredicto para el
// mismo informe) y creaba otra fila. Los agentes están controlados; `reports`
// es el fake de provenance-fixture, que evalúa las condiciones SQL reales y la
// clave primaria. La exclusión mutua en Postgres se prueba en
// audit-result-idempotency.db.test.ts.
// ---------------------------------------------------------------------------

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ db: null as unknown, workspace: null as string | null }));

vi.mock('@/lib/auth/require-session', () => ({ requireAuthSession: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/lib/db/client', () => ({ getDb: () => state.db }));
vi.mock('@/lib/db/workspace', () => ({ getCurrentWorkspaceId: vi.fn(async () => state.workspace) }));
vi.mock('@/lib/agents/financial/audit/orchestrator', () => ({ orchestrateAudit: vi.fn() }));
vi.mock('@/lib/agents/financial/quality/agent', () => ({ runQualityAudit: vi.fn() }));

import { POST as consolidate } from '../../financial-report/consolidate/route';
import { POST as auditRoute } from '../route';
import { POST as qualityRoute } from '../../financial-quality/route';
import { orchestrateAudit } from '@/lib/agents/financial/audit/orchestrator';
import { runQualityAudit } from '@/lib/agents/financial/quality/agent';
import type { AuditReport } from '@/lib/agents/financial/audit/types';
import type { QualityAssessment } from '@/lib/agents/financial/quality/types';
import { getTelemetryContext } from '@/lib/db/telemetry';
import { FINANCIAL_AUDIT_RESULT_KIND } from '@/lib/reports/audit-result-version';
import { FINANCIAL_AUDIT_SLOT_KIND } from '@/lib/reports/audit-result-slot';
import {
  PROVENANCE_COMPANY,
  consolidateBody,
  makeReportsTableFake,
} from '@/lib/reports/__tests__/provenance-fixture';

const W1 = '11111111-1111-4111-8111-111111111111';
const W2 = '22222222-2222-4222-8222-222222222222';
const previousDbUrl = process.env.DATABASE_URL;
let fake: ReturnType<typeof makeReportsTableFake>;
let info: ReturnType<typeof vi.spyOn>;

type Ref = { reportId: string; reportHash: string };
type Json = Record<string, unknown> & {
  auditRef?: { resultId: string; resultHash: string };
  qualityRef?: { resultId: string; resultHash: string };
};

const post = (route: (r: Request) => Promise<Response>, body: unknown, stream = false) =>
  route(new Request('http://localhost/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(stream ? { 'X-Stream': 'true' } : {}) },
    body: JSON.stringify(body),
  }));
const audit = async (body: unknown) => (await (await post(auditRoute, body)).json()) as Json;
const quality = async (body: unknown) => (await (await post(qualityRoute, body)).json()) as Json;

/** Cada ejecución de los agentes da otro veredicto, como un LLM. */
function makeAudit(run: number, failed = false): AuditReport {
  const domains = ['niif', 'tributario', 'legal', 'revisoria'] as const;
  return {
    company: { ...PROVENANCE_COMPANY, niifGroup: 2 },
    auditorResults: domains.map((domain, i) => ({
      domain, auditorName: `Auditor ${domain}`, complianceScore: 80 + run,
      findings: [], summary: '', fullContent: `# ${domain}`, failed: failed && i === 0,
    })),
    overallScore: 80 + run,
    opinionType: 'favorable',
    opinionText: `Ejecución ${run}`,
    consolidatedFindings: [],
    findingCounts: { critico: 0, alto: 0, medio: 0, bajo: 0, informativo: 0 },
    executiveSummary: '',
    consolidatedReport: '# Dictámenes',
    generatedAt: '2026-12-27T00:00:00.000Z',
  };
}
function makeQuality(run: number): QualityAssessment {
  return {
    overallScore: 70 + run,
    grade: 'B',
    dimensions: [{ name: 'Trazabilidad', score: 88, framework: 'ISO 42001', findings: [], recommendations: [] }],
    ifrs18Readiness: { ready: false, score: 70, gaps: [] },
    dataQuality: { completeness: 90, accuracy: 92, consistency: 88, timeliness: 80, validity: 91 },
    aiGovernance: { traceability: 90, explainability: 85, antiHallucination: 95, humanOversight: 80 },
    executiveSummary: '',
    fullReport: '# Meta-auditoría',
    generatedAt: '2026-12-27T00:00:00.000Z',
  };
}

async function newVersion(workspace = W1): Promise<Ref> {
  state.workspace = workspace;
  const res = await post(consolidate, consolidateBody());
  const { reportRef } = (await res.json()) as { reportRef?: Ref };
  expect(reportRef).toBeDefined();
  return reportRef!;
}

const resultRows = () => fake.rows.filter((r) => r.kind === FINANCIAL_AUDIT_RESULT_KIND);
const slotRows = () => fake.rows.filter((r) => r.kind === FINANCIAL_AUDIT_SLOT_KIND);
const outcomes = () => info.mock.calls
  .map((c: unknown[]) => String(c[0]))
  .filter((l: string) => l.startsWith('[audit-result] '))
  .map((l: string) => JSON.parse(l.slice('[audit-result] '.length)) as Record<string, unknown>);

/** Agente que no termina hasta que la prueba lo suelta. */
function holdAudit() {
  let finish!: (a: AuditReport) => void;
  let fail!: (e: Error) => void;
  vi.mocked(orchestrateAudit).mockImplementationOnce(() => new Promise((res, rej) => { finish = res; fail = rej; }));
  return { finish: (a: AuditReport) => finish(a), fail: (e: Error) => fail(e) };
}
const started = (n: number) => vi.waitFor(() => expect(orchestrateAudit).toHaveBeenCalledTimes(n));
const fakeClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

beforeAll(() => {
  process.env.DATABASE_URL = 'postgres://fake-for-tests';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => {
  if (previousDbUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = previousDbUrl;
});
beforeEach(() => {
  vi.clearAllMocks();
  info = vi.spyOn(console, 'info').mockImplementation(() => {});
  fake = makeReportsTableFake();
  state.db = fake.db;
  state.workspace = W1;
  let a = 0;
  let q = 0;
  vi.mocked(orchestrateAudit).mockReset().mockImplementation(async () => makeAudit(++a));
  vi.mocked(runQualityAudit).mockReset().mockImplementation(async () => makeQuality(++q));
});
afterEach(() => vi.useRealTimers());

describe('reintento', () => {
  it('Parte IV: devuelve el mismo resultado sin correr los agentes ni crear otra fila, y lo declara', async () => {
    const reportRef = await newVersion();
    const first = await audit({ reportRef });
    const retry = await audit({ reportRef });
    expect(orchestrateAudit).toHaveBeenCalledTimes(1);
    expect(resultRows()).toHaveLength(1);
    expect(first.reused).toBe(false);
    const { createdAt } = resultRows()[0].data as { createdAt: string };
    expect(retry).toEqual({ ...first, reused: true, issuedAt: createdAt });
  });

  it('Parte V: respuesta perdida después de guardar → el reintento recibe la guardada', async () => {
    const reportRef = await newVersion();
    const { auditRef } = await audit({ reportRef });
    await post(qualityRoute, { reportRef, auditRef }); // La respuesta nunca se lee.
    const retry = await quality({ reportRef, auditRef });
    expect(runQualityAudit).toHaveBeenCalledTimes(1);
    expect(retry).toMatchObject({ reused: true, overallScore: 71, qualityComplete: true, persistence: { status: 'persisted' } });
    expect(resultRows().map((r) => r.id)).toContain(retry.qualityRef!.resultId);
  });

  it('SSE: el resultado reutilizado llega por los mismos eventos', async () => {
    const reportRef = await newVersion();
    const first = await audit({ reportRef });
    const res = await post(auditRoute, { reportRef }, true);
    expect(res.headers.get('content-type')).toBe('text/event-stream');
    const events = (await res.text()).split('\n\n').filter(Boolean).map((b) => {
      const [event, data] = b.split('\ndata: ');
      return { event: event.slice('event: '.length), data: JSON.parse(data) };
    });
    expect(events.filter((e) => e.data.type === 'auditor_complete').map((e) => e.data.score)).toEqual([81, 81, 81, 81]);
    const last = events.at(-1)!;
    expect(last.event).toBe('result');
    expect(last.data).toMatchObject({ reused: true, auditRef: first.auditRef, opinionText: 'Ejecución 1' });
    expect(orchestrateAudit).toHaveBeenCalledTimes(1);
  });

  it('la telemetría distingue reutilizado de generado, sin tokens, y los agentes miden contra el tenant', async () => {
    const reportRef = await newVersion();
    let ctx: unknown;
    vi.mocked(orchestrateAudit).mockImplementationOnce(async () => {
      ctx = getTelemetryContext();
      return makeAudit(1);
    });
    const { auditRef } = await audit({ reportRef });
    await audit({ reportRef });
    expect(ctx).toEqual({ workspaceId: W1, reportId: reportRef.reportId });
    expect(outcomes().map((o) => [o.outcome, o.resultId])).toEqual([
      ['generated', auditRef!.resultId], ['reused', auditRef!.resultId],
    ]);
    expect(JSON.stringify(outcomes())).not.toMatch(/token/i);
  });
});

describe('qué NO se reutiliza', () => {
  it('regenerate: true emite otro resultado, que pasa a ser el vigente; otro tipo → 400', async () => {
    const reportRef = await newVersion();
    const first = await audit({ reportRef });
    const second = await audit({ reportRef, regenerate: true });
    expect(second.reused).toBe(false);
    expect(second.auditRef!.resultId).not.toBe(first.auditRef!.resultId);
    expect((await audit({ reportRef })).auditRef).toEqual(second.auditRef);
    expect(orchestrateAudit).toHaveBeenCalledTimes(2);
    expect((await post(auditRoute, { reportRef, regenerate: 'sí' })).status).toBe(400);
    expect((await post(qualityRoute, { reportRef, regenerate: 1 })).status).toBe(400);
    expect(orchestrateAudit).toHaveBeenCalledTimes(2);
  });

  it('otra versión del informe, otro idioma u otra Parte IV', async () => {
    const reportRef = await newVersion();
    const a1 = await audit({ reportRef });
    expect((await audit({ reportRef: await newVersion() })).reused).toBe(false);
    expect((await audit({ reportRef, language: 'en' })).reused).toBe(false);
    const a2 = await audit({ reportRef, regenerate: true });
    await quality({ reportRef, auditRef: a1.auditRef });
    expect((await quality({ reportRef, auditRef: a2.auditRef })).reused).toBe(false);
    expect((await quality({ reportRef })).reused).toBe(false);
    expect((await quality({ reportRef, auditRef: a1.auditRef })).reused).toBe(true);
  });

  it('otro workspace: ni ve el informe ni alcanza un resultado apuntado en su reserva', async () => {
    const reportRef = await newVersion(W1);
    const { auditRef } = await audit({ reportRef });
    state.workspace = W2;
    expect((await post(auditRoute, { reportRef })).status).toBe(404);
    // La misma versión plantada en W2, con una reserva que apunta al resultado de W1.
    const own = fake.rows.find((r) => r.id === reportRef.reportId)!;
    fake.rows.splice(fake.rows.indexOf(own), 1, { ...own, workspaceId: W2 });
    const mine = await audit({ reportRef });
    expect(mine.reused).toBe(false);
    const slot = slotRows().find((r) => r.workspaceId === W2)!;
    (slot.data as { result: unknown }).result = auditRef;
    expect((await audit({ reportRef })).reused).toBe(false);
  });

  it('un resultado incompleto o alterado', async () => {
    const reportRef = await newVersion();
    vi.mocked(orchestrateAudit).mockImplementationOnce(async () => makeAudit(9, true));
    expect((await audit({ reportRef })).auditComplete).toBe(false);
    const complete = await audit({ reportRef });
    expect(complete).toMatchObject({ reused: false, auditComplete: true });
    // Parte V sobre una Parte IV parcial: nunca es completa, nunca se reutiliza.
    const partialRef = resultRows().find((r) => (r.data as { complete: boolean }).complete === false)!;
    const viaPartial = {
      reportRef,
      auditRef: { resultId: partialRef.id, resultHash: (partialRef.data as { resultHash: string }).resultHash },
    };
    await quality(viaPartial);
    expect((await quality(viaPartial)).reused).toBe(false);

    const row = resultRows().find((r) => r.id === complete.auditRef!.resultId)!;
    (row.data as { result: AuditReport }).result.overallScore = 100;
    const after = await audit({ reportRef });
    expect(after.reused).toBe(false);
    expect(after.overallScore).not.toBe(100);
  });

  it('una regeneración parcial no desplaza al resultado completo vigente', async () => {
    const reportRef = await newVersion();
    const complete = await audit({ reportRef });
    vi.mocked(orchestrateAudit).mockImplementationOnce(async () => makeAudit(9, true));
    expect((await audit({ reportRef, regenerate: true })).auditComplete).toBe(false);
    expect(await audit({ reportRef })).toMatchObject({ reused: true, auditRef: complete.auditRef });
  });

  it('un resultado íntegro que no responde a la petición aunque la reserva lo apunte', async () => {
    const reportRef = await newVersion();
    const es = await audit({ reportRef, language: 'es' });
    const en = await audit({ reportRef, language: 'en' });
    const slot = slotRows().find((r) => JSON.stringify(r.data).includes(es.auditRef!.resultId))!;
    (slot.data as { result: unknown }).result = en.auditRef;
    expect((await audit({ reportRef, language: 'es' })).reused).toBe(false);
  });

  it('si no se pudo guardar, el reintento vuelve a generar; sin base de datos no hay reserva', async () => {
    const reportRef = await newVersion();
    const insert = fake.db.insert;
    let slotTaken = false;
    fake.db.insert = () => {
      if (slotTaken) throw new Error('almacenamiento caído');
      slotTaken = true;
      return insert();
    };
    expect(await audit({ reportRef })).toMatchObject({ reused: false, persistence: { status: 'not_persisted' } });
    fake.db.insert = insert;
    expect(await audit({ reportRef })).toMatchObject({ reused: false, persistence: { status: 'persisted' } });
    expect(orchestrateAudit).toHaveBeenCalledTimes(2);
  });
});

describe('concurrencia', () => {
  it('dos solicitudes simultáneas corren los agentes una vez y reciben el mismo resultado', async () => {
    const reportRef = await newVersion();
    fakeClock();
    const agent = holdAudit();
    const a = audit({ reportRef });
    const b = audit({ reportRef });
    await started(1);
    await vi.advanceTimersByTimeAsync(10_000);
    agent.finish(makeAudit(1));
    await vi.advanceTimersByTimeAsync(3_000);
    const [ra, rb] = await Promise.all([a, b]);
    expect(orchestrateAudit).toHaveBeenCalledTimes(1);
    expect(ra.auditRef).toEqual(rb.auditRef);
    expect([ra.reused, rb.reused].sort()).toEqual([false, true]);
    expect(resultRows()).toHaveLength(1);
  });

  it('dos regeneraciones simultáneas comparten el resultado nuevo', async () => {
    const reportRef = await newVersion();
    const old = await audit({ reportRef });
    fakeClock();
    const agent = holdAudit();
    const a = audit({ reportRef, regenerate: true });
    const b = audit({ reportRef, regenerate: true });
    await started(2);
    await vi.advanceTimersByTimeAsync(4_000);
    agent.finish(makeAudit(2));
    await vi.advanceTimersByTimeAsync(3_000);
    const [ra, rb] = await Promise.all([a, b]);
    expect(orchestrateAudit).toHaveBeenCalledTimes(2);
    expect(ra.auditRef).toEqual(rb.auditRef);
    expect(ra.auditRef).not.toEqual(old.auditRef);
  });

  it('el fallo del agente libera la reserva: la que espera lo releva y el resultado anterior sigue vigente', async () => {
    const reportRef = await newVersion();
    fakeClock();
    const agent = holdAudit();
    const a = post(auditRoute, { reportRef });
    const b = audit({ reportRef });
    await started(1);
    agent.fail(new Error('LLM caído'));
    await vi.advanceTimersByTimeAsync(3_000);
    expect((await a).status).toBe(500);
    const done = await b;
    expect(done.reused).toBe(false);
    expect(orchestrateAudit).toHaveBeenCalledTimes(2);

    vi.mocked(orchestrateAudit).mockRejectedValueOnce(new Error('LLM caído'));
    expect((await post(auditRoute, { reportRef, regenerate: true })).status).toBe(500);
    expect(await audit({ reportRef })).toMatchObject({ reused: true, auditRef: done.auditRef });
  });

  it('agotada la espera responde 409 con Retry-After (SSE: error con código) sin correr los agentes', async () => {
    const reportRef = await newVersion();
    fakeClock();
    const agent = holdAudit();
    const a = audit({ reportRef });
    await started(1);
    const b = post(auditRoute, { reportRef });
    const c = post(auditRoute, { reportRef }, true).then((r) => r.text());
    await vi.advanceTimersByTimeAsync(241_000);
    const busy = await b;
    expect(busy.status).toBe(409);
    expect(busy.headers.get('Retry-After')).toBe('5');
    expect(((await busy.json()) as { code: string }).code).toBe('AUDIT_RESULT_IN_PROGRESS');
    const text = await c;
    expect(text).toContain('event: waiting');
    expect(text).toMatch(/event: error\ndata: .*AUDIT_RESULT_IN_PROGRESS/);
    expect(orchestrateAudit).toHaveBeenCalledTimes(1);
    agent.finish(makeAudit(1));
    expect((await a).reused).toBe(false);
  });

  it('una reserva abandonada caduca; el dueño vencido no pisa la del relevo', async () => {
    const reportRef = await newVersion();
    fakeClock();
    const dead = holdAudit();
    const first = audit({ reportRef });
    await started(1);
    // Antes de vencer (300 s de función + 60 s de margen) sigue reservada.
    vi.setSystemTime(Date.now() + 359_000);
    const early = post(auditRoute, { reportRef });
    await vi.advanceTimersByTimeAsync(0);
    expect(orchestrateAudit).toHaveBeenCalledTimes(1);
    const relief = holdAudit();
    await vi.advanceTimersByTimeAsync(2_000);
    await started(2);
    // El primero resucita y guarda lo suyo: no suelta la reserva ajena.
    dead.finish(makeAudit(1));
    const late = await first;
    expect(late.reused).toBe(false);
    relief.finish(makeAudit(2));
    const current = (await (await early).json()) as Json;
    expect(current.auditRef).not.toEqual(late.auditRef);
    expect((await audit({ reportRef })).auditRef).toEqual(current.auditRef);
    expect(orchestrateAudit).toHaveBeenCalledTimes(2);
  });
});
