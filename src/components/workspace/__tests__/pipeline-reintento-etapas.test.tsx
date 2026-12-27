// Fallo de una etapa del informe (NIIF, estrategia o gobierno): qué se le dice a
// la persona, cuándo se ofrece reintentar y que no pierda lo que ya cargó. Monta
// el componente con el contexto real en linkedom; sólo se simula la red.
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installDom, mountPoint } from '@/hooks/__tests__/_dom';
import { makeExportableReport } from '@/lib/agents/financial/__fixtures__/coherent-niif-report';
import { DOCUMENT_MAX_CHARS } from '@/lib/validation/schemas';
import type { NiifReportIntake, PipelineState } from '@/types/platform';
import { detectMissingPhases } from '../pipeline-resilience';
import { resolveReportExportBlock } from '../report-export-gate';
import {
  PipelinePhaseError,
  classifyPhaseFailure,
  intakeDraftFromRun,
  phaseFailureAction,
  phaseFailureCopy,
  phaseFailureText,
  type PhaseFailureKind,
} from '../phase-failure';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/workspace',
  useSearchParams: () => new URLSearchParams(),
}));

const http = (status: number, payload: unknown = {}) =>
  new PipelinePhaseError(`HTTP ${status}`, { status, payload });
const event = (code: string, extra: object = {}) =>
  new PipelinePhaseError(code, { payload: { code, ...extra } });

describe('clasificación del fallo de la etapa NIIF', () => {
  const cases: Array<[string, unknown, PhaseFailureKind, 'retry' | 'fix' | 'none']> = [
    ['red caída', new TypeError('Failed to fetch'), 'network', 'retry'],
    ['429', http(429, { error: 'Too many requests.' }), 'busy', 'retry'],
    ['límite del proveedor', event('openai_rate_limited'), 'busy', 'retry'],
    ['500', http(500), 'server', 'retry'],
    ['error interno en la transmisión', event('internal_error'), 'server', 'retry'],
    ['504', http(504), 'timeout', 'retry'],
    ['transmisión cortada', new PipelinePhaseError('x', { endedEarly: true }), 'timeout', 'retry'],
    ['sesión vencida', http(401), 'session', 'retry'],
    ['balance que no cuadra (evento)', event('BALANCE_VALIDATION_FAILED'), 'balance', 'fix'],
    ['balance que no cuadra (422)', http(422, { code: 'BALANCE_VALIDATION_FAILED' }), 'balance', 'fix'],
    ['filas y totales distintos', http(422, { code: 'PREPROCESSED_MISMATCH' }), 'balance', 'fix'],
    ['dato inválido', http(400), 'data', 'fix'],
    ['archivo demasiado grande', http(413), 'size', 'fix'],
    ['servicio mal configurado', event('openai_quota_exceeded'), 'service', 'none'],
  ];

  it.each(cases)('%s', (_name, err, kind, action) => {
    const failure = classifyPhaseFailure(err, 'niif');
    expect(failure.kind).toBe(kind);
    expect(phaseFailureAction(failure)).toBe(action);
  });

  it('ningún mensaje muestra códigos, JSON ni nombres técnicos', () => {
    for (const [, err] of cases) {
      for (const language of ['es', 'en'] as const) {
        for (const phase of ['niif', 'strategy', 'governance'] as const) {
          const text = phaseFailureText(classifyPhaseFailure(err, phase), language);
          expect(text).not.toMatch(/HTTP|\{|OPENAI|NIIF|stream|caché/i);
        }
      }
    }
  });

  it('un dato inválido dice cuál es', () => {
    const failure = classifyPhaseFailure(
      http(400, { details: ['instructions: String must contain at most 2000', 'company.nit: Required', 'company.name: Required'] }),
      'niif',
    );
    expect(phaseFailureCopy(failure, 'es').items).toEqual([
      'Las instrucciones pasan de 2.000 caracteres.',
      'Los datos de la empresa están incompletos.',
    ]);
    expect(phaseFailureCopy({ ...failure, fields: ['balance'] }, 'es').items[0]).toContain(
      DOCUMENT_MAX_CHARS.toLocaleString('es-CO'),
    );
  });

  it('en las etapas siguientes dice qué quedó listo y qué falló', () => {
    const strategy = phaseFailureCopy(classifyPhaseFailure(http(500), 'strategy'), 'es');
    expect(strategy.progress).toMatch(/^Los estados financieros ya están listos\./);
    expect(strategy.message).toContain('preparar los indicadores y proyecciones');
    const governance = phaseFailureCopy(classifyPhaseFailure(http(500), 'governance'), 'en');
    expect(governance.progress).toContain('financial statements and the ratios and projections are ready');
    expect(governance.message).toContain('prepare the minutes and compliance');
    // El balance ya pasó: no se le pide corregir un archivo que está bien.
    const stale = classifyPhaseFailure(http(422, { code: 'PREPROCESSED_MISMATCH' }), 'governance');
    expect(phaseFailureCopy(stale, 'es').message).toContain('ya no coincide');
  });

  it('conserva la referencia para soporte de un error interno', () => {
    const ref = '0b9c7d1e-2f3a-4b5c-8d6e-7f8091a2b3c4';
    const failure = classifyPhaseFailure(event('internal_error', { detail: `Referencia ${ref} si persiste.` }), 'niif');
    expect(phaseFailureCopy(failure, 'es').message).toContain(ref);
  });
});

const intake = {
  caseType: 'niif_report',
  company: { name: 'Empresa Prueba SAS', nit: '900123456-1', entityType: 'SAS' },
  niifGroup: 2,
  fiscalPeriod: '2024',
  rawData: 'codigo,nombre,saldo\n1105,Caja,100',
  outputOptions: {},
  specialInstructions: 'Separar inventarios',
  excludedFactIds: ['f1'],
} as unknown as NiifReportIntake;

it('el borrador recuperado no arrastra los ajustes ni la marca de borrador del archivo anterior', () => {
  const draft = intakeDraftFromRun({
    ...intake,
    adjustmentLedger: { adjustments: [] },
    provisional: { active: true, reason: 'x' },
  } as unknown as NiifReportIntake);
  expect(draft).toEqual(intake);
});

describe('pantalla del informe NIIF tras fallar una etapa', () => {
  const NIIF = '/api/financial-report/niif';
  const STRATEGY = '/api/financial-report/strategy';
  const GOVERNANCE = '/api/financial-report/governance';
  let respond: () => Promise<Response>;
  let respondLater: (url: string) => Promise<Response>;
  let calls: string[];
  let bodies: string[];
  let root: Root | null;
  let container: HTMLElement;
  let ctx: ReturnType<typeof import('@/context/WorkspaceContext').useWorkspace>;
  let show: (visible: boolean) => Promise<void>;

  const sse = (name: string, data: unknown) =>
    Promise.resolve(new Response(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`));
  const pending = () => new Promise<Response>(() => {});
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  const text = () => (container.textContent ?? '').replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
  const click = (label: string, times = 1) =>
    act(async () => {
      const el = button(label);
      if (!el) throw new Error(`No está el botón «${label}» en: ${text()}`);
      for (let i = 0; i < times; i++) {
        el.dispatchEvent(new window.Event('click', { bubbles: true, cancelable: true }));
      }
    });

  beforeEach(async () => {
    installDom();
    vi.resetModules();
    const store = new Map<string, string>([['language', 'es']]);
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('sessionStorage', storage);
    bodies = [];
    calls = [];
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      calls.push(url);
      if (url === STRATEGY || url === GOVERNANCE) return respondLater(url);
      if (url !== NIIF) return Promise.resolve(Response.json({}));
      bodies.push(String(init?.body));
      return respond();
    }));

    const { WorkspaceProvider, useWorkspace } = await import('@/context/WorkspaceContext');
    const { LanguageProvider } = await import('@/context/LanguageContext');
    const { PipelineWorkspace } = await import('../PipelineWorkspace');
    const { createRoot } = await import('react-dom/client');
    function Screen({ visible }: { visible: boolean }) {
      const value = useWorkspace();
      ctx = value;
      return visible ? <PipelineWorkspace /> : null;
    }
    container = mountPoint();
    root = createRoot(container);
    show = (visible) =>
      act(async () => {
        root!.render(
          <LanguageProvider>
            <WorkspaceProvider>
              <Screen visible={visible} />
            </WorkspaceProvider>
          </LanguageProvider>,
        );
      });
    await show(true);
  });

  afterEach(async () => {
    await act(async () => root?.unmount());
    vi.unstubAllGlobals();
  });

  /** Lo que hace el formulario al enviarse. */
  const start = async () => {
    await act(async () => {
      ctx.setPipelineInput(intake);
      ctx.setPipelineState((prev: PipelineState) => ({ ...prev, mode: 'running', currentStage: 1 }));
    });
    await settle();
  };

  it('fallo del servidor: reintenta con los mismos datos y un doble clic lanza una sola corrida', async () => {
    respond = () => Promise.resolve(Response.json({ error: 'Internal' }, { status: 500 }));
    await start();
    expect(bodies).toHaveLength(1);
    expect(text()).toContain('por un fallo del servidor');
    expect(text()).not.toMatch(/HTTP|Internal/);
    expect(button('Continuar de todas formas')).toBeUndefined();
    expect(button('Revisar el balance')).toBeUndefined();

    respond = pending;
    await click('Reintentar', 2);
    await settle();
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toBe(bodies[0]);
    expect(JSON.parse(bodies[1])).toMatchObject({
      rawData: intake.rawData,
      instructions: 'Separar inventarios',
      excludedFactIds: ['f1'],
    });
    expect(ctx.pipelineState.mode).toBe('running');
    expect(button('Reintentar')).toBeUndefined();
  });

  it('un reintento que vuelve a fallar se puede repetir', async () => {
    respond = () => Promise.resolve(Response.json({}, { status: 429 }));
    await start();
    expect(text()).toContain('Espere un minuto');
    await click('Reintentar');
    await settle();
    await click('Reintentar');
    await settle();
    expect(bodies).toHaveLength(3);
  });

  it('balance que no cuadra: dice qué corregir, no ofrece repetir y lleva a cambiar el archivo sin perder los datos', async () => {
    respond = () =>
      sse('error', {
        code: 'BALANCE_VALIDATION_FAILED',
        reasons: ['[2024] El activo supera al pasivo más patrimonio en $100.'],
        suggestedAccounts: ['3605'],
      });
    await start();
    expect(text()).toContain('El activo supera al pasivo más patrimonio en $100.');
    expect(text()).toContain('3605');
    expect(button('Reintentar')).toBeUndefined();
    expect(button('Continuar de todas formas')).toBeUndefined();
    expect(button('Revisar el balance')).toBeDefined();

    await click('Cambiar el archivo');
    expect(ctx.intakeModalOpen).toBe(true);
    expect(ctx.activeCaseType).toBe('niif_report');
    expect(ctx.intakeDrafts.niif_report).toEqual(intake);
    expect(bodies).toHaveLength(1);
  });

  it('no pisa un borrador más nuevo del formulario', async () => {
    respond = () => Promise.resolve(Response.json({}, { status: 413 }));
    await start();
    const newer = { ...intake, specialInstructions: 'Otra cosa' };
    await act(async () => ctx.setIntakeDraft('niif_report', newer));
    await click('Cambiar el archivo');
    expect(ctx.intakeDrafts.niif_report).toEqual(newer);
  });

  it('si la persona sale y vuelve, sigue viendo el motivo y puede reintentar', async () => {
    respond = () => sse('progress', { type: 'stage_start', stage: 1 }); // cierra sin resultado
    await start();
    expect(text()).toContain('se agotó el tiempo o se cortó la conexión');
    await show(false);
    await show(true);
    expect(bodies).toHaveLength(1);
    expect(text()).toContain('se agotó el tiempo o se cortó la conexión');
    respond = pending;
    await click('Reintentar');
    expect(bodies).toHaveLength(2);
  });

  it('con un informe anterior guardado, al volver muestra el fallo y deja abrir el anterior sin perder lo cargado', async () => {
    const report = makeExportableReport();
    await act(async () =>
      ctx.setLastCompletedReport({
        report,
        rawData: 'x',
        company: report.company,
        conversationId: 'report-anterior',
        turns: [],
      }),
    );
    respond = () => Promise.resolve(Response.json({}, { status: 503 }));
    await start();
    await show(false);
    await show(true);
    expect(text()).toContain('El informe no se completó');
    await click('Ver el informe anterior');
    await settle();
    expect(ctx.pipelineState.mode).toBe('complete');
    expect(ctx.pipelineInput).toBeNull();
    expect(ctx.intakeDrafts.niif_report).toEqual(intake);
    expect(bodies).toHaveLength(1);
  });

  it('una corrida reemplazada no muestra su cancelación como fallo de la nueva', async () => {
    let close!: () => void;
    respond = () =>
      Promise.resolve(new Response(new ReadableStream({ start: (c) => { close = () => c.close(); } })));
    await start();
    respond = pending;
    await act(async () => ctx.setPipelineInput({ ...intake, fiscalPeriod: '2023' } as NiifReportIntake));
    await act(async () => close());
    await settle();
    expect(bodies).toHaveLength(2);
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(ctx.pipelineState.mode).toBe('running');
  });

  describe('estrategia y gobierno', () => {
    const done = makeExportableReport();
    const niifOk = () =>
      sse('niif_phase', {
        niif: done.niifAnalysis,
        context: { bindingTotals: 'TOTALES', preprocessed: null, company: done.company },
      });
    const strategyOk = () => sse('strategy_phase', { strategy: done.strategicAnalysis });
    const error500 = () => Promise.resolve(Response.json({ error: 'Internal' }, { status: 500 }));
    const count = (url: string) => calls.filter((c) => c === url).length;

    it('falla estrategia: dice qué quedó listo y un doble clic repite sólo esa etapa, una vez', async () => {
      respond = niifOk;
      respondLater = error500;
      await start();
      expect(text()).toContain('Los estados financieros ya están listos.');
      expect(text()).toContain('preparar los indicadores y proyecciones por un fallo del servidor');
      expect(text()).not.toMatch(/HTTP|Internal/);
      expect(button('Continuar de todas formas')).toBeUndefined();
      expect(button('Cambiar los datos')).toBeUndefined();

      respondLater = pending;
      await click('Reintentar indicadores y proyecciones', 2);
      await settle();
      expect([count(NIIF), count(STRATEGY), count(GOVERNANCE)]).toEqual([1, 2, 0]);
    });

    it('falla gobierno: un doble clic repite sólo gobierno, una vez', async () => {
      respond = niifOk;
      respondLater = (url) => (url === STRATEGY ? strategyOk() : error500());
      await start();
      expect(text()).toContain('Los estados financieros y los indicadores y proyecciones ya están listos.');

      respondLater = pending;
      await click('Reintentar acta y cumplimiento', 2);
      await settle();
      expect([count(NIIF), count(STRATEGY), count(GOVERNANCE)]).toEqual([1, 1, 2]);
    });

    it('«Ver lo que ya está listo» abre las partes hechas sin otra corrida y desde ahí se completa', async () => {
      respond = niifOk;
      respondLater = (url) => (url === STRATEGY ? strategyOk() : error500());
      await start();
      const before = calls.length;
      await click('Ver lo que ya está listo');
      await settle();
      expect(ctx.pipelineState.mode).toBe('complete');
      expect(ctx.pipelineState.completedStages).toEqual([1, 2]);
      expect(ctx.pipelineInput).toEqual(intake);
      expect(calls.filter((c) => c.startsWith('/api/financial-report/')).length).toBe(
        calls.slice(0, before).filter((c) => c.startsWith('/api/financial-report/')).length,
      );
      // Los indicadores ya pagados quedan en el informe guardado, no sólo en memoria.
      const saved = ctx.lastCompletedReport!.report;
      expect(saved.strategicAnalysis).toEqual(JSON.parse(JSON.stringify(done.strategicAnalysis)));
      expect(detectMissingPhases(saved)).toEqual(['governance']);
      expect(resolveReportExportBlock(saved)?.reason).toBe('incomplete');

      respondLater = pending;
      const complete = Array.from(container.querySelectorAll('[role="alert"] button'));
      expect(complete).toHaveLength(1);
      await click(complete[0].textContent!.trim(), 2);
      await settle();
      expect([count(NIIF), count(STRATEGY), count(GOVERNANCE)]).toEqual([1, 1, 2]);
    });

    it('fallo del servicio: avisa a soporte y no ofrece repetir', async () => {
      respond = niifOk;
      respondLater = () => sse('error', { code: 'openai_quota_exceeded', detail: 'Cuota de OpenAI agotada.' });
      await start();
      expect(text()).toContain('Avise a soporte');
      expect(text()).not.toContain('OpenAI');
      expect(button('Reintentar indicadores y proyecciones')).toBeUndefined();
      expect(button('Ver lo que ya está listo')).toBeDefined();
    });

    it('al salir y volver tras fallar gobierno, se completa sin repetir lo ya pagado', async () => {
      respond = niifOk;
      respondLater = (url) => (url === STRATEGY ? strategyOk() : error500());
      await start();
      await show(false);
      await show(true);
      await settle();
      respondLater = pending;
      const complete = container.querySelector('[role="alert"] button');
      await click(complete!.textContent!.trim());
      await settle();
      expect([count(NIIF), count(STRATEGY), count(GOVERNANCE)]).toEqual([1, 1, 2]);
    });
  });
});
