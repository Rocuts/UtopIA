// ---------------------------------------------------------------------------
// Recibo de emisión: el archivo que entrega /export es el que un tercero
// comprueba en /api/verificar por su huella
// ---------------------------------------------------------------------------
// El Excel y el PDF son los REALES (sin mocks de render): lo que se prueba es
// que la huella firmada es la de los bytes entregados. `reports` es el fake que
// evalúa las condiciones SQL reales; Postgres se prueba en
// src/lib/reports/__tests__/file-receipt-store.db.test.ts.
// ---------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import ExcelJS from 'exceljs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ db: null as unknown, workspace: null as string | null }));

vi.mock('@/lib/auth/require-session', () => ({ requireAuthSession: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/lib/db/client', () => ({ getDb: () => state.db }));
vi.mock('@/lib/db/workspace', () => ({ getCurrentWorkspaceId: vi.fn(async () => state.workspace) }));

import { POST as consolidate } from '../../financial-report/consolidate/route';
import { POST as exportReport } from '../../financial-report/export/route';
import { POST as verificar } from '../route';
import type { AuditReport } from '@/lib/agents/financial/audit/types';
import { keyPairFromSeed } from '@/lib/security/pqc/hybrid-signature';
import { persistAuditResult } from '@/lib/reports/audit-result-store';
import { buildAuditResultVersion } from '@/lib/reports/audit-result-version';
import { FILE_RECEIPT_FORMAT, fileReceiptId, signFileReceipt, type SignedFileReceipt } from '@/lib/reports/file-receipt';
import { FINANCIAL_FILE_RECEIPT_KIND, registerIssuedFile } from '@/lib/reports/file-receipt-store';
import { signInContext } from '@/lib/reports/signed-declaration';
import {
  PROVENANCE_COMPANY,
  consolidateBody,
  makeReportsTableFake,
} from '@/lib/reports/__tests__/provenance-fixture';

const W1 = '11111111-1111-4111-8111-111111111111';
const W2 = '22222222-2222-4222-8222-222222222222';
const SEED = Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 5 + 3) % 256)).toString('base64');

let fake: ReturnType<typeof makeReportsTableFake>;
let ipCounter = 0;
const previousDbUrl = process.env.DATABASE_URL;

type Ref = { reportId: string; reportHash: string };

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

async function issue(extra: Record<string, unknown> = {}): Promise<Ref> {
  const res = await consolidate(post('/x', consolidateBody(extra)));
  expect(res.status).toBe(200);
  return ((await res.json()) as { reportRef: Ref }).reportRef;
}

async function download(body: Record<string, unknown>) {
  const res = await exportReport(post('/x', body));
  expect(res.status).toBe(200);
  return { bytes: Buffer.from(await res.arrayBuffer()), receipt: res.headers.get('X-Report-File-Receipt') };
}

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

async function verify(body: unknown) {
  const res = await verificar(post('/api/verificar', body, { 'x-real-ip': `10.1.0.${++ipCounter}` }));
  const text = await res.text();
  return { status: res.status, text, json: JSON.parse(text) as { result?: string; document?: SignedFileReceipt } };
}
const verifyFile = (bytes: Uint8Array) => verify({ fileSha256: sha(bytes) });

const receipts = () => fake.rows.filter((r) => r.kind === FINANCIAL_FILE_RECEIPT_KIND);

function makeAudit(opinionText: string): AuditReport {
  return {
    company: { ...PROVENANCE_COMPANY, niifGroup: 2 },
    auditorResults: (['niif', 'tributario', 'legal', 'revisoria'] as const).map((domain) => ({
      domain, auditorName: `Auditor ${domain}`, complianceScore: 90,
      findings: [], summary: `${domain}: ${opinionText}`, fullContent: `# ${domain}`, failed: false,
    })),
    overallScore: 90,
    opinionType: 'favorable',
    opinionText,
    consolidatedFindings: [],
    findingCounts: { critico: 0, alto: 0, medio: 0, bajo: 0, informativo: 0 },
    executiveSummary: opinionText,
    consolidatedReport: `# Dictámenes\n\n${opinionText}`,
    generatedAt: '2026-09-25T00:00:00.000Z',
  };
}

beforeAll(() => {
  process.env.DATABASE_URL = 'postgres://fake-for-tests';
});
afterAll(() => {
  if (previousDbUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = previousDbUrl;
});
beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fake = makeReportsTableFake();
  state.db = fake.db;
  state.workspace = W1;
  vi.stubEnv('UTOPIA_SIGNING_SEED', SEED);
  vi.stubEnv('UTOPIA_SIGNING_PUBLIC_KEYS_PREV', '');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('archivo descargado → comprobable por su huella', () => {
  it.each([
    ['excel', 'xlsx', 'PK', 'sellado'],
    // El composer marca BORRADOR el PDF de esta versión (comparativos
    // impracticables): el recibo sigue la marca del archivo.
    ['pdf-elite', 'pdf', '%PDF', 'borrador'],
  ])('%s: los bytes entregados son los del recibo; un byte distinto ya no coincide', async (format, fileFormat, magic, status) => {
    const reportRef = await issue();
    const { bytes, receipt } = await download({ reportRef, format });
    expect(bytes.subarray(0, magic.length).toString()).toBe(magic);
    expect(receipt).toBe('registered');

    const { json, text } = await verifyFile(bytes);
    expect(json).toMatchObject({ result: 'valid', keyStatus: 'active' });
    expect(json.document!.declaration).toEqual({
      format: FILE_RECEIPT_FORMAT,
      ...reportRef,
      contractVersion: expect.any(String),
      fileFormat,
      fileSize: bytes.length,
      fileSha256: sha(bytes),
      issuedAt: expect.any(String),
      status,
    });
    for (const secret of [PROVENANCE_COMPANY.name, '900123456', W1]) expect(text).not.toContain(secret);
    expect(JSON.stringify(receipts()[0])).not.toContain('900123456');
    // El recibo descargado se verifica también como JSON, sin consultar la base.
    expect((await verify(json.document)).json).toEqual(json);

    const altered = Buffer.from(bytes);
    altered[altered.length >> 1] ^= 1;
    expect((await verifyFile(altered)).text).toBe('{"result":"invalid"}');
  }, 60_000);

  it('abrir el Excel, cambiar el dictamen y conservar el código deja de coincidir (Partes IV/V cubiertas)', async () => {
    const reportRef = await issue();
    const saved = await persistAuditResult({
      workspaceId: W1,
      version: buildAuditResultVersion({
        part: 'iv', reportRef, auditRef: null, language: 'es', result: makeAudit('Opinión CON salvedades por cartera.'),
      }),
    });
    if (saved.status !== 'persisted') throw new Error('no persistió');
    const { bytes, receipt } = await download({ reportRef, auditRef: saved.ref, format: 'excel' });
    expect(receipt).toBe('registered');
    expect((await verifyFile(bytes)).json.result).toBe('valid');

    const book = new ExcelJS.Workbook();
    await book.xlsx.load(bytes as unknown as ArrayBuffer);
    let edited = 0;
    book.eachSheet((sheet) =>
      sheet.eachRow((row) =>
        row.eachCell((cell) => {
          if (typeof cell.value === 'string' && cell.value.includes('CON salvedades por cartera')) {
            cell.value = cell.value.replace('CON salvedades por cartera', 'sin salvedades');
            edited++;
          }
        }),
      ),
    );
    // El dictamen viaja en el archivo: por eso la huella lo cubre.
    expect(edited).toBeGreaterThan(0);
    const forged = Buffer.from(await book.xlsx.writeBuffer());
    expect((await verifyFile(forged)).json).toEqual({ result: 'invalid' });
    // El código de la versión sigue siendo válido: por sí solo no acredita el archivo.
    expect((await verify(reportRef)).json.result).toBe('valid');
  }, 60_000);

  it('una versión BORRADOR da un recibo borrador', async () => {
    const reportRef = await issue({ provisional: { active: true, reason: 'Continuar de todas formas' } });
    const { bytes } = await download({ reportRef, format: 'excel' });
    expect((await verifyFile(bytes)).json.document!.declaration.status).toBe('borrador');
  }, 60_000);

  it('sin clave de firma se descarga igual, sin recibo ni cabecera', async () => {
    vi.stubEnv('UTOPIA_SIGNING_SEED', '');
    const reportRef = await issue();
    const { bytes, receipt } = await download({ reportRef, format: 'excel' });
    expect(receipt).toBeNull();
    expect(receipts()).toHaveLength(0);
    expect((await verifyFile(bytes)).json).toEqual({ result: 'invalid' });
  }, 60_000);

  it('si no se puede guardar el recibo, la descarga sigue y no se declara verificable', async () => {
    const reportRef = await issue();
    state.db = { ...fake.db, insert: () => { throw new Error('caída'); } };
    const { bytes, receipt } = await download({ reportRef, format: 'excel' });
    expect(bytes.subarray(0, 2).toString()).toBe('PK');
    expect(receipt).toBe('unavailable');
    expect((await verifyFile(bytes)).json).toEqual({ result: 'invalid' });
  }, 60_000);
});

describe('registro y consulta por huella', () => {
  const bytes = Buffer.from('contenido de prueba');
  const file = {
    workspaceId: W1,
    reportId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    reportHash: 'ab'.repeat(32),
    fileFormat: 'pdf' as const,
    bytes,
    draft: false,
  };

  it('la consulta pública es por clave primaria: ni recorre la tabla ni filtra por jsonb', async () => {
    await registerIssuedFile(file);
    fake.queries.length = 0;
    expect((await verifyFile(bytes)).json.result).toBe('valid');
    expect(fake.queries).toHaveLength(1);
    expect(fake.queries[0].sql).toContain('"reports"."id" = $1');
    expect(fake.queries[0].sql).not.toContain('"data"');
    expect(fake.queries[0].params[0]).toBe(fileReceiptId(sha(bytes)));
    expect(fileReceiptId(sha(bytes))).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('la misma huella emitida dos veces conserva el primer recibo', async () => {
    expect(await registerIssuedFile(file)).toBe('registered');
    const first = JSON.stringify(receipts()[0].data);
    expect(await registerIssuedFile(file)).toBe('registered');
    expect(receipts()).toHaveLength(1);
    expect(JSON.stringify(receipts()[0].data)).toBe(first);
  });

  it('otro workspace u otro informe no ocupa ni sobrescribe la huella, y no se declara registrado', async () => {
    await registerIssuedFile(file);
    const first = JSON.stringify(receipts()[0]);
    expect(await registerIssuedFile({ ...file, workspaceId: W2 })).toBe('unavailable');
    expect(await registerIssuedFile({ ...file, reportId: 'ffffffff-bbbb-4ccc-8ddd-eeeeeeeeeeee' })).toBe('unavailable');
    expect(receipts()).toHaveLength(1);
    expect(JSON.stringify(receipts()[0])).toBe(first);
  });

  it('un recibo manipulado, copiado a otra huella o firmado en el contexto de versión no es válido', async () => {
    await registerIssuedFile(file);
    const row = receipts()[0];
    const genuine = row.data as SignedFileReceipt;
    const signer = keyPairFromSeed(SEED);
    const otherSha = sha(Buffer.from('otro archivo'));
    const forgeries: SignedFileReceipt[] = [
      { ...genuine, declaration: { ...genuine.declaration, status: 'borrador' } },
      signFileReceipt({ ...genuine.declaration, fileSha256: otherSha }, signer),
      signInContext(genuine.declaration, 'utopia.firma-informe.v1', signer) as SignedFileReceipt,
    ];
    for (const forged of forgeries) {
      row.data = forged;
      expect((await verifyFile(bytes)).json).toEqual({ result: 'invalid' });
    }
  });

  it('firmado con una clave no publicada → clave desconocida', async () => {
    await registerIssuedFile(file);
    vi.stubEnv('UTOPIA_SIGNING_SEED', '');
    expect((await verifyFile(bytes)).json).toEqual({ result: 'unknown_key' });
  });

  it('una base que no responde no retiene la descarga', async () => {
    vi.useFakeTimers();
    const never = new Promise(() => {});
    const query = { onConflictDoNothing: () => query, returning: () => never };
    state.db = { insert: () => ({ values: () => query }) };
    const pending = registerIssuedFile(file);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await pending).toBe('unavailable');
  });

  it.each([5, '', 'ab', 'z'.repeat(64), `${'a'.repeat(64)} `])('huella mal formada %j → 400 sin consultar', async (fileSha256) => {
    expect((await verify({ fileSha256 })).status).toBe(400);
    expect(fake.queries).toHaveLength(0);
  });

  it('con la base caída responde 503, nunca "no coincide"', async () => {
    state.db = { select: () => { throw new Error('caída'); } };
    expect((await verifyFile(bytes)).status).toBe(503);
  });
});
