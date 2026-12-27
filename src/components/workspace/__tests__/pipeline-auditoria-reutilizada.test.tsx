// Idempotencia de las Partes IV/V en el cliente: aviso de "resultado ya
// emitido", regenerar, y volver a pedir lo que otra solicitud aún genera.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import { AuditReuseNotice } from '../AuditReuseNotice';
import { fetchJSONWithRetry, regenerateAudits, runAuditInBackground } from '../PipelineWorkspace';
import { auditReuseNotice } from '@/lib/reports/audit-result-notice';
import { attachServerVersion, type ReportProvenance } from '@/lib/reports/report-ref';
import { makeExportableReport } from '@/lib/agents/financial/__fixtures__/coherent-niif-report';
import type { AuditReport } from '@/lib/agents/financial/audit/types';
import type { QualityAssessment } from '@/lib/agents/financial/quality/types';

const REF = { reportId: '0b9c7d1e-2f3a-4b5c-8d6e-7f8091a2b3c4', reportHash: 'a'.repeat(64) };
const report = attachServerVersion(makeExportableReport(), REF as ReportProvenance);
const ref = (c: string) => ({ resultId: `5c1d7e2f-3a4b-4c5d-8e6f-70819${c.repeat(7)}`, resultHash: c.repeat(64) });
const audit = (c: string, reused: boolean) => ({
  overallScore: 90, auditorResults: [], auditRef: ref(c), auditComplete: true, reused,
  ...(reused ? { issuedAt: '2026-12-20T10:00:00.000Z' } : {}),
}) as unknown as AuditReport;
const quality = (c: string, reused: boolean) => ({
  grade: 'B', overallScore: 80, qualityRef: ref(c), qualityComplete: true, reused,
  ...(reused ? { issuedAt: '2026-12-21T10:00:00.000Z' } : {}),
}) as unknown as QualityAssessment;

const fetchMock = vi.fn();
const sse = (event: string, data: unknown) => new Response(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
const busy = () => Response.json({ code: 'AUDIT_RESULT_IN_PROGRESS' }, { status: 409 });
const sent = () => fetchMock.mock.calls.map(([url, init]) => [url, JSON.parse(init.body)]);
const signal = () => new AbortController().signal;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('aviso de resultado ya emitido', () => {
  it('nombra las Partes reutilizadas y su fecha; sin ninguna no aparece', () => {
    expect(auditReuseNotice(audit('a', false), quality('b', false), 'es')).toBeNull();
    expect(auditReuseNotice({ overallScore: 1 }, null, 'es')).toBeNull();
    const es = auditReuseNotice(audit('a', true), quality('b', true), 'es')!;
    expect(es).toMatch(/ya emitido: los dictámenes \(Parte IV\) y la meta-auditoría \(Parte V\).*2026-12-20 y 2026-12-21/);
    expect(auditReuseNotice(audit('a', false), quality('b', true), 'en')).toMatch(/already issued: the meta-audit \(Part V\)/);
  });

  it('ofrece regenerar junto al aviso', () => {
    const html = renderToStaticMarkup(
      <AuditReuseNotice auditReport={audit('a', true)} qualityReport={null} language="es" onRegenerate={async () => null} />,
    );
    expect(html).toContain('Resultado ya emitido');
    expect(html).toMatch(/<button[^>]*>.*Regenerar<\/button>/);
    expect(renderToStaticMarkup(
      <AuditReuseNotice auditReport={audit('a', false)} qualityReport={null} language="es" onRegenerate={async () => null} />,
    )).toBe('');
  });
});

describe('regenerateAudits', () => {
  it('con Parte IV reutilizada: pide otra y rehace la Parte V sobre ella', async () => {
    fetchMock.mockResolvedValueOnce(sse('result', audit('c', false))).mockResolvedValueOnce(Response.json(quality('d', false)));
    const out = await regenerateAudits({ report, auditReport: audit('a', true), qualityReport: quality('b', true), signal: signal() });
    expect(sent()).toEqual([
      ['/api/financial-audit', { reportRef: REF, regenerate: true }],
      ['/api/financial-quality', { reportRef: REF, auditRef: ref('c') }],
    ]);
    expect(out).toMatchObject({ error: null, auditReport: { auditRef: ref('c') }, qualityReport: { qualityRef: ref('d') } });
  });

  it('con sólo la Parte V reutilizada: no vuelve a correr la Parte IV', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(quality('d', false)));
    await regenerateAudits({ report, auditReport: audit('a', false), qualityReport: quality('b', true), signal: signal() });
    expect(sent()).toEqual([['/api/financial-quality', { reportRef: REF, auditRef: ref('a'), regenerate: true }]]);
  });

  it('una regeneración perdida no se repite sola; una Parte V fallida no conserva la que leyó otra Parte IV', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const lost = await regenerateAudits({ report, auditReport: audit('a', true), qualityReport: quality('b', true), signal: signal() });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(lost).toMatchObject({ auditReport: { auditRef: ref('a') }, qualityReport: { qualityRef: ref('b') } });
    expect(lost.error).toContain('Failed to fetch');

    fetchMock.mockReset()
      .mockResolvedValueOnce(sse('result', audit('c', false)))
      .mockResolvedValueOnce(new Response('caído', { status: 500 }));
    const partial = await regenerateAudits({ report, auditReport: audit('a', true), qualityReport: quality('b', true), signal: signal() });
    expect(partial).toMatchObject({ auditReport: { auditRef: ref('c') }, qualityReport: null });
    expect(partial.error).toContain('500');
  });
});

describe('otra solicitud sigue generando el mismo resultado', () => {
  it('la meta-auditoría se vuelve a pedir tras el 409; otro 409 falla de una vez', async () => {
    fetchMock.mockResolvedValueOnce(busy()).mockResolvedValueOnce(Response.json(quality('b', true)));
    const p = fetchJSONWithRetry('/api/financial-quality', { method: 'POST' });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await p).toMatchObject({ reused: true });

    fetchMock.mockReset().mockResolvedValue(Response.json({ code: 'AUDIT_RESULT_MISMATCH' }, { status: 409 }));
    await expect(fetchJSONWithRetry('/x', {})).rejects.toThrow('HTTP 409');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('la espera es acotada', async () => {
    fetchMock.mockImplementation(async () => busy());
    const p = expect(fetchJSONWithRetry('/x', {})).rejects.toThrow('HTTP 409');
    await vi.advanceTimersByTimeAsync(60_000);
    await p;
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('la auditoría SSE se vuelve a pedir, sin regenerar otra vez', async () => {
    fetchMock
      .mockResolvedValueOnce(sse('error', { detail: 'en curso', code: 'AUDIT_RESULT_IN_PROGRESS' }))
      .mockResolvedValueOnce(sse('result', audit('c', true)));
    const p = runAuditInBackground({
      report, preprocessed: null, signal: signal(), regenerate: true,
      callbacks: { onAuditorStarted() {}, onAuditorComplete() {}, onAllAuditorsComplete() {}, onFindings() {} },
    });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await p).toMatchObject({ ok: true, value: { auditRef: ref('c') } });
    expect(sent().map(([, b]) => b.regenerate)).toEqual([true, undefined]);
  });
});
