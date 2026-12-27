// ---------------------------------------------------------------------------
// Firma de informes de punta a punta: /consolidate firma, /export la imprime y
// un tercero la verifica en /api/verificar
// ---------------------------------------------------------------------------
// Mismo alcance que procedencia-servidor.route.test.ts: `reports` es un fake
// que evalúa las condiciones SQL reales del store; no prueba Postgres (ver
// financial-report-store.db.test.ts).
// ---------------------------------------------------------------------------

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { Readable } from 'node:stream';

const state = vi.hoisted(() => ({ db: null as unknown, workspace: null as string | null }));

vi.mock('@/lib/auth/require-session', () => ({ requireAuthSession: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/lib/db/client', () => ({ getDb: () => state.db }));
vi.mock('@/lib/db/workspace', () => ({ getCurrentWorkspaceId: vi.fn(async () => state.workspace) }));
vi.mock('@/lib/export/excel-export', () => ({ generateFinancialExcel: vi.fn(async () => Buffer.from('xlsx')) }));
vi.mock('@/lib/export/pdf-elite-react', () => ({
  composeEditorialReport: vi.fn(() => ({ appendix: { validationWarnings: [] } })),
  renderEditorialReportToStream: vi.fn(),
}));

import { POST as consolidate } from '../../financial-report/consolidate/route';
import { POST as exportReport } from '../../financial-report/export/route';
import { GET as publicKeys } from '../../../.well-known/utopia-signing-keys.json/route';
import { POST as verificar } from '../route';
import { proxy } from '@/proxy';
import { generateFinancialExcel } from '@/lib/export/excel-export';
import { composeEditorialReport, renderEditorialReportToStream } from '@/lib/export/pdf-elite-react';
import { decodePublicKey, encodePublicKey, keyPairFromSeed } from '@/lib/security/pqc/hybrid-signature';
import { checkSignedDeclaration, verificationCode, type SignedReportDeclaration } from '@/lib/reports/signed-declaration';
import type { ReportSignatureSummary } from '@/lib/reports/report-ref';
import {
  PROVENANCE_COMPANY,
  consolidateBody,
  makeReportsTableFake,
} from '@/lib/reports/__tests__/provenance-fixture';

const W1 = '11111111-1111-4111-8111-111111111111';
const MISSING_ID = '33333333-3333-4333-8333-333333333333';
const SEED = Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 5 + 3) % 256)).toString('base64');
const NEXT_SEED = Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 11 + 9) % 256)).toString('base64');

let fake: ReturnType<typeof makeReportsTableFake>;
let ipCounter = 0;
const previousDbUrl = process.env.DATABASE_URL;

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

type Consolidated = {
  reportRef: { reportId: string; reportHash: string };
  provenance: { signature?: ReportSignatureSummary };
};

async function issue(extra: Record<string, unknown> = {}): Promise<Consolidated> {
  const res = await consolidate(post('/api/financial-report/consolidate', consolidateBody(extra)));
  expect(res.status).toBe(200);
  return (await res.json()) as Consolidated;
}

/** Cada consulta sale de otra IP salvo que la prueba fije una. */
async function verify(body: unknown, ip = `10.0.0.${++ipCounter}`) {
  const res = await verificar(post('/api/verificar', body, { 'x-real-ip': ip }));
  const text = await res.text();
  return { status: res.status, text, json: JSON.parse(text) as Record<string, unknown>, headers: res.headers };
}

const stored = () => fake.rows[0].data as { signature: SignedReportDeclaration; reportHash: string };

beforeAll(() => {
  process.env.DATABASE_URL = 'postgres://fake-for-tests';
});
afterAll(() => {
  if (previousDbUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = previousDbUrl;
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fake = makeReportsTableFake();
  state.db = fake.db;
  state.workspace = W1;
  vi.stubEnv('UTOPIA_SIGNING_SEED', SEED);
  vi.stubEnv('UTOPIA_SIGNING_PUBLIC_KEYS_PREV', '');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://ejemplo.test/');
  vi.mocked(renderEditorialReportToStream).mockImplementation(async () => Readable.from(['%PDF-test']));
});
afterEach(() => vi.unstubAllEnvs());

describe('firma al persistir', () => {
  it('guarda la declaración junto a la versión sin cambiar su huella ni publicar datos del cliente', async () => {
    const out = await issue();
    const { signature: signed, reportHash } = stored();
    expect(signed.declaration).toMatchObject({
      reportId: out.reportRef.reportId,
      reportHash,
      period: '2025',
      status: 'sellado',
    });
    expect(fake.rows[0].id).toBe(out.reportRef.reportId);
    expect(checkSignedDeclaration(signed, [keyPairFromSeed(SEED).publicKey]).result).toBe('valid');
    const text = JSON.stringify(signed);
    expect(text).not.toContain('900123456');
    expect(text).not.toContain(PROVENANCE_COMPANY.name);
    expect(out.provenance.signature).toMatchObject({
      state: 'valid',
      status: 'sellado',
      verifyUrl: 'https://ejemplo.test/verificar',
    });
  });

  it('el override BORRADOR firma el estado borrador', async () => {
    await issue({ provisional: { active: true, reason: 'Continuar de todas formas' } });
    expect(stored().signature.declaration.status).toBe('borrador');
  });

  it.each(['', 'semilla-rota'])('con semilla "%s" se guarda igual y se declara sin firma', async (seed) => {
    vi.stubEnv('UTOPIA_SIGNING_SEED', seed);
    const out = await issue();
    expect(out.provenance.signature).toBeUndefined();
    expect(stored()).not.toHaveProperty('signature');
    const res = await exportReport(post('/x', { reportRef: out.reportRef, format: 'excel' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Report-Provenance')).toBe('verified');
    expect(res.headers.get('X-Report-Signature')).toBeNull();
    expect(vi.mocked(generateFinancialExcel).mock.calls[0][0].report.consolidatedReport).toContain(
      'SIN FIRMA ELECTRÓNICA DE INTEGRIDAD',
    );
    expect((await verify(out.reportRef)).json).toEqual({ result: 'unsigned' });
  });
});

describe('export por reportRef conserva y muestra la firma', () => {
  it('Excel y PDF imprimen código, kid, algoritmo, URL y naturaleza jurídica', async () => {
    const { reportRef, provenance } = await issue();
    const { code, kid } = provenance.signature!;
    const expected = [code, kid, 'Ed25519+ML-DSA-65', 'https://ejemplo.test/verificar', 'No es una firma digital certificada'];

    const excel = await exportReport(post('/x', { reportRef, format: 'excel' }));
    expect(excel.headers.get('X-Report-Signature')).toBe('valid');
    expect(excel.headers.get('X-Report-Signature-Kid')).toBe(kid);
    const sheet = vi.mocked(generateFinancialExcel).mock.calls[0][0].report.consolidatedReport;
    for (const s of expected) expect(sheet).toContain(s);

    const pdf = await exportReport(post('/x', { reportRef, format: 'pdf-elite' }));
    expect(pdf.status).toBe(200);
    const doc = vi.mocked(composeEditorialReport).mock.results[0].value as unknown as {
      appendix: { validationWarnings: string[]; integritySeal: { title: string; lines: string[] } };
    };
    for (const s of expected) expect(doc.appendix.integritySeal.lines.join('\n')).toContain(s);
    // La firma no se rotula como advertencia.
    expect(doc.appendix.validationWarnings.join('\n')).not.toContain(code);
    // Exportar no crea otra versión: sólo un recibo por archivo.
    expect(fake.rows.map((r) => r.kind)).toEqual(['financial_report', 'financial_file_receipt', 'financial_file_receipt']);
  });

  it('una versión firmada con una clave que ya no se publica se exporta y lo dice', async () => {
    const { reportRef } = await issue();
    vi.stubEnv('UTOPIA_SIGNING_SEED', '');
    const res = await exportReport(post('/x', { reportRef, format: 'excel' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Report-Signature')).toBe('unknown-key');
    expect(vi.mocked(generateFinancialExcel).mock.calls[0][0].report.consolidatedReport).toContain(
      'FIRMA DE INTEGRIDAD NO VERIFICABLE',
    );
  });

  it('una firma alterada, o auténtica pero de otra versión, no se exporta (409)', async () => {
    const first = await issue();
    await issue();
    const genuine = stored().signature;
    const other = (fake.rows[1].data as { signature: SignedReportDeclaration }).signature;
    for (const forged of [
      other,
      { ...genuine, signature: { ...genuine.signature, ed25519: other.signature.ed25519 } },
      { ...genuine, declaration: { ...genuine.declaration, status: 'borrador' as const } },
    ]) {
      (fake.rows[0].data as { signature: unknown }).signature = forged;
      const res = await exportReport(post('/x', { reportRef: first.reportRef, format: 'excel' }));
      expect(res.status).toBe(409);
      expect((await verify(first.reportRef)).json).toEqual({ result: 'invalid' });
    }
  });
});

describe('POST /api/verificar', () => {
  it('válido por código, por id+huella y por el JSON firmado (éste sin consultar la base)', async () => {
    const { reportRef, provenance } = await issue();
    const byRef = await verify(reportRef);
    expect(byRef.json).toEqual({ result: 'valid', keyStatus: 'active', document: stored().signature });
    expect(byRef.headers.get('cache-control')).toBe('no-store');
    expect((await verify({ code: provenance.signature!.code })).json).toEqual(byRef.json);
    const queries = fake.queries.length;
    expect((await verify(byRef.json.document)).json).toEqual(byRef.json);
    expect(fake.queries).toHaveLength(queries);
  });

  it('la respuesta no lleva nombre, NIT, cifras ni workspace', async () => {
    const { reportRef } = await issue();
    const { text } = await verify(reportRef);
    for (const secret of [PROVENANCE_COMPANY.name, 'EMPRESA PRUEBA', '900123456', '1000000', W1]) {
      expect(text).not.toContain(secret);
    }
  });

  it('id existente con otra huella e id inexistente responden exactamente igual (no enumera)', async () => {
    const { reportRef } = await issue();
    const otherHash = 'f'.repeat(64);
    const answers = [
      await verify({ reportId: reportRef.reportId, reportHash: otherHash }),
      await verify({ reportId: MISSING_ID, reportHash: reportRef.reportHash }),
      await verify({ code: verificationCode(reportRef.reportId, otherHash) }),
      await verify({ code: verificationCode(MISSING_ID, reportRef.reportHash) }),
    ];
    for (const a of answers) expect([a.status, a.text]).toEqual([200, '{"result":"invalid"}']);
  });

  it('un resultado de las Partes IV/V no es verificable aunque se conozca su id', async () => {
    const { reportRef } = await issue();
    fake.rows[0].kind = 'financial_audit_result';
    expect((await verify(reportRef)).json).toEqual({ result: 'invalid' });
  });

  it('versión anterior sin firma → sin firma', async () => {
    const { reportRef } = await issue();
    delete (fake.rows[0].data as { signature?: unknown }).signature;
    expect((await verify(reportRef)).json).toEqual({ result: 'unsigned' });
  });

  it('declaración manipulada → no válida; con otra clave → clave desconocida', async () => {
    await issue();
    const doc = stored().signature;
    expect((await verify({ ...doc, declaration: { ...doc.declaration, period: '2024' } })).json).toEqual({ result: 'invalid' });
    vi.stubEnv('UTOPIA_SIGNING_SEED', NEXT_SEED);
    expect((await verify(doc)).json).toEqual({ result: 'unknown_key' });
  });

  it('tras rotar la clave, lo antiguo verifica con la clave retirada publicada', async () => {
    const { reportRef } = await issue();
    vi.stubEnv('UTOPIA_SIGNING_SEED', NEXT_SEED);
    expect((await verify(reportRef)).json).toEqual({ result: 'unknown_key' });
    vi.stubEnv('UTOPIA_SIGNING_PUBLIC_KEYS_PREV', encodePublicKey(keyPairFromSeed(SEED).publicKey));
    expect((await verify(reportRef)).json).toMatchObject({ result: 'valid', keyStatus: 'retired' });
  });

  it.each([
    ['JSON roto', '{'],
    ['arreglo', []],
    ['vacío', {}],
    ['código corto', { code: 'ABC' }],
    ['código que no es texto', { code: 5 }],
    ['id mal formado', { reportId: "x' OR 1=1", reportHash: 'f'.repeat(64) }],
    ['cuerpo enorme', { code: 'A'.repeat(20_000) }],
  ])('%s → 400 sin consultar la base', async (_name, body) => {
    const res = await verify(body);
    expect(res.status).toBe(400);
    expect(fake.queries).toHaveLength(0);
  });

  it('sin base o con la base caída responde 503, nunca "no válido"', async () => {
    const { reportRef } = await issue();
    state.db = { select: () => { throw new Error('caída'); } };
    expect((await verify(reportRef)).status).toBe(503);
    delete process.env.DATABASE_URL;
    try {
      expect((await verify(reportRef)).status).toBe(503);
    } finally {
      process.env.DATABASE_URL = 'postgres://fake-for-tests';
    }
  });

  it('limita por la IP del borde, que x-forwarded-for del cliente no puede cambiar', async () => {
    const hit = (spoofed: string) =>
      verificar(post('/api/verificar', { code: 'ABC' }, { 'x-forwarded-for': `${spoofed}, 203.0.113.9` }));
    for (let i = 0; i < 20; i++) expect((await hit(`1.1.1.${i}`)).status).toBe(400);
    const limited = await hit('2.2.2.2');
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});

describe('claves públicas', () => {
  it('publica activa y retiradas, sin la semilla, y el kid se recalcula de ellas', async () => {
    vi.stubEnv('UTOPIA_SIGNING_PUBLIC_KEYS_PREV', encodePublicKey(keyPairFromSeed(NEXT_SEED).publicKey));
    const text = await (await publicKeys()).text();
    expect(text).not.toContain(SEED);
    const { keys } = JSON.parse(text) as { keys: Array<Record<string, string>> };
    expect(keys.map((k) => k.status)).toEqual(['active', 'retired']);
    for (const k of keys) {
      expect(Object.keys(k).sort()).toEqual(['alg', 'ed25519', 'kid', 'mlDsa65', 'status']);
      expect(decodePublicKey(`${k.ed25519}.${k.mlDsa65}`)?.kid).toBe(k.kid);
    }
  });

  it('sin semilla responde una lista vacía', async () => {
    vi.stubEnv('UTOPIA_SIGNING_SEED', '');
    expect(await (await publicKeys()).json()).toEqual({ format: 'utopia.signing-keys.v1', keys: [] });
  });
});

describe('acceso público a través del proxy', () => {
  const passes = (res: Response) => res.headers.get('x-middleware-next') === '1';

  it('con autenticación configurada, la página, las claves y la API no piden sesión ni Origin', async () => {
    vi.stubEnv('BETTER_AUTH_SECRET', 'test-only-secret');
    expect(passes(await proxy(new NextRequest('https://e.test/verificar')))).toBe(true);
    expect(passes(await proxy(new NextRequest('https://e.test/.well-known/utopia-signing-keys.json')))).toBe(true);
    expect(passes(await proxy(new NextRequest('https://e.test/api/verificar', { method: 'POST' })))).toBe(true);
    const guarded = await proxy(new NextRequest('https://e.test/api/financial-report/export', { method: 'POST' }));
    expect(guarded.status).toBe(401);
  });
});
