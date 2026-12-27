import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@vercel/firewall', () => ({ checkRateLimit: async () => ({ rateLimited: false }) }));
import { proxy } from '../proxy';

afterEach(() => vi.unstubAllEnvs());

const MB = 1024 * 1024;
const post = (path: string, length: number) =>
  proxy(
    new NextRequest(`https://example.com${path}`, {
      method: 'POST',
      headers: { origin: 'https://example.com', host: 'example.com', 'content-length': String(length) },
    }),
  );

describe('tope de cuerpo en el proxy', () => {
  it.each([
    ['/api/sentinel/check', 64 * 1024],
    ['/api/upload', 101 * MB],
    ['/api/upload/blob-token', 64 * 1024],
    ['/api/accounting/journal', 2 * MB],
    ['/api/accounting/banking/imports', 7 * MB],
    ['/api/financial-report/niif', 5 * MB],
  ])('%s admite hasta %i bytes', async (path, limit) => {
    expect((await post(path, limit)).status).toBe(200);
    expect((await post(path, limit + 1)).status).toBe(413);
  });

  it('/api/v1 deja el tope a su propio handler (problem+json)', async () => {
    expect((await post('/api/v1/trial-balances', 3 * MB)).status).toBe(200);
  });
});

it('security.txt se sirve sin sesión', async () => {
  vi.stubEnv('BETTER_AUTH_SECRET', 'test-only-secret');
  const res = await proxy(new NextRequest('https://example.com/.well-known/security.txt'));
  expect(res.status).toBe(200);
  expect(res.headers.get('location')).toBeNull();
});

it('la lectura del último balance no comparte el cupo del análisis fiscal con IA', async () => {
  const get = (path: string) =>
    proxy(new NextRequest(`https://example.com${path}`, { headers: { 'x-real-ip': '203.0.113.7' } }));
  const status = async (path: string, n: number) => {
    let last = 0;
    for (let i = 0; i < n; i++) last = (await get(path)).status;
    return last;
  };
  expect(await status('/api/escudo/fiscal-anchor', 60)).toBe(200);
  expect(await status('/api/escudo/fiscal', 11)).toBe(429);
});

it('desconectar un ERP: sólo desde el propio sitio y con su propio cupo', async () => {
  const pedir = (origin: string | null, ip: string) =>
    proxy(
      new NextRequest('https://example.com/api/erp/disconnect', {
        method: 'POST',
        headers: { host: 'example.com', 'x-real-ip': ip, ...(origin ? { origin } : {}) },
      }),
    );
  expect((await pedir('https://example.com', '203.0.113.8')).status).toBe(200);
  expect((await pedir('https://otro.example', '203.0.113.8')).status).toBe(403);
  expect((await pedir(null, '203.0.113.8')).status).toBe(403);
  let last = 0;
  for (let i = 0; i < 11; i++) last = (await pedir('https://example.com', '203.0.113.9')).status;
  expect(last).toBe(429);
});
