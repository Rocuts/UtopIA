// ---------------------------------------------------------------------------
// Salida HTTP de los conectores ERP: contra un servidor local de verdad, con
// la conexión vigilada sustituida sólo en el último paso (a dónde se conecta).
// ---------------------------------------------------------------------------
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import zlib from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  local: true,
  port: 0,
  hosts: [] as string[],
  lookups: [] as unknown[],
  dns: vi.fn(async () => [{ address: '127.0.0.1', family: 4 }]),
}));

vi.mock('node:dns/promises', () => ({ lookup: h.dns }));
vi.mock('node:https', async (original) => {
  const real = await original<typeof import('node:https')>();
  return {
    ...real,
    request: (url: URL, opts: http.RequestOptions, cb: (r: http.IncomingMessage) => void) => {
      h.hosts.push(url.host);
      h.lookups.push(opts.lookup);
      if (!h.local) return real.request(url, opts, cb);
      return http.request(
        { ...opts, lookup: undefined, host: '127.0.0.1', port: h.port, path: url.pathname + url.search },
        cb,
      );
    },
  };
});

import { fetchWithSafeRedirects } from '@/lib/erp/validate-base-url';
import { fetchPublic } from '../ssrf-fetch';

interface Seen {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
  body: string;
}
const seen: Seen[] = [];
const JSON_BODY = JSON.stringify({ nombre: 'Peñón' });

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const url = req.url ?? '';
    seen.push({ method: req.method ?? '', url, headers: req.headers, body });
    const code = Number(/^\/r(\d{3})$/.exec(url)?.[1] ?? 0);
    if (code) return void res.writeHead(code, { location: '/json' }).end('salto');
    if (url === '/otro') return void res.writeHead(307, { location: 'https://otro.com/json' }).end();
    if (url === '/interno') return void res.writeHead(302, { location: 'https://10.0.0.1/x' }).end();
    if (url === '/claro') return void res.writeHead(302, { location: 'http://api.erp.com/x' }).end();
    if (url === '/bucle') return void res.writeHead(302, { location: '/bucle' }).end();
    if (url === '/vacio') return void res.writeHead(204).end();
    if (url === '/lento') return void res.writeHead(200).write('{"a":');
    if (url === '/cortado') {
      res.writeHead(200, { 'content-length': '100' });
      res.write('x');
      return void setTimeout(() => res.destroy(), 20);
    }
    const encoded = {
      '/gzip': ['gzip', zlib.gzipSync(JSON_BODY)],
      '/deflate': ['deflate', zlib.deflateSync(JSON_BODY)],
      '/br': ['br', zlib.brotliCompressSync(JSON_BODY)],
    }[url] as [string, Buffer] | undefined;
    if (encoded) return void res.writeHead(200, { 'content-encoding': encoded[0] }).end(encoded[1]);
    res.setHeader('set-cookie', ['B1SESSION=1', 'ROUTEID=2']);
    res.statusCode = url === '/error' ? 503 : 200;
    res.end(JSON_BODY);
  });
});

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  h.port = (server.address() as AddressInfo).port;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});
beforeEach(() => {
  h.local = true;
  h.hosts.length = h.lookups.length = seen.length = 0;
  h.dns.mockClear();
});

const API = 'https://api.erp.com';

describe('fetchPublic', () => {
  it('envía método, cabeceras y cuerpo, y devuelve una Response completa', async () => {
    const res = await fetchPublic(`${API}/json?a=1`, {
      method: 'POST',
      headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
      body: '{"ñ":1}',
    });
    expect(res.ok).toBe(true);
    expect(await res.json()).toEqual({ nombre: 'Peñón' });
    expect(res.headers.getSetCookie()).toEqual(['B1SESSION=1', 'ROUTEID=2']);
    expect(seen[0]).toMatchObject({ method: 'POST', url: '/json?a=1', body: '{"ñ":1}' });
    expect(seen[0].headers).toMatchObject({ authorization: 'Bearer t', 'content-length': '8' });
  });

  it('un formulario conserva su content-type', async () => {
    await fetchPublic(`${API}/json`, { method: 'POST', body: new URLSearchParams({ a: 'b c' }) });
    expect(seen[0].body).toBe('a=b+c');
    expect(seen[0].headers['content-type']).toMatch(/x-www-form-urlencoded/);
  });

  it.each(['/gzip', '/deflate', '/br'])('descomprime %s', async (path) => {
    expect(await (await fetchPublic(API + path)).json()).toEqual({ nombre: 'Peñón' });
  });

  it('estados sin cuerpo y de error', async () => {
    expect((await fetchPublic(`${API}/vacio`)).status).toBe(204);
    const res = await fetchPublic(`${API}/error`);
    expect([res.ok, res.status, res.statusText]).toEqual([false, 503, 'Service Unavailable']);
  });

  it('el plazo también corta la lectura del cuerpo, y un corte del servidor es un error', async () => {
    const res = await fetchPublic(`${API}/lento`, { signal: AbortSignal.timeout(100) });
    await expect(res.json()).rejects.toThrow();
    await expect((await fetchPublic(`${API}/cortado`)).text()).rejects.toThrow();
  });

  it('una cancelación conserva su nombre', async () => {
    await expect(fetchPublic(`${API}/json`, { signal: AbortSignal.abort() })).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('comprueba la dirección en la propia conexión', async () => {
    h.local = false; // `node:https` real: no llega a abrir el socket
    const err = (await fetchPublic(`${API}/json`).catch((e: unknown) => e)) as TypeError;
    expect(err).toBeInstanceOf(TypeError);
    expect(err.message).toBe('fetch failed');
    expect(String(err.cause)).toMatch(/red privada o local/);
    expect(h.dns).toHaveBeenCalledWith('api.erp.com', { all: true });
    expect(seen).toHaveLength(0);
  });

  it.each(['https://10.0.0.1/x', 'https://[::1]/x', 'http://api.erp.com/x', 'https://localhost/x'])(
    'no abre conexión hacia %s',
    async (url) => {
      await expect(fetchPublic(url)).rejects.toThrow();
      expect(h.hosts).toHaveLength(0);
    },
  );
});

describe('fetchWithSafeRedirects', () => {
  const post = (path: string) =>
    fetchWithSafeRedirects(API + path, {
      method: 'POST',
      headers: { Authorization: 'Bearer t', 'X-Api-Key': 'k', Accept: 'application/json' },
      body: '{}',
    });

  it.each([
    [301, 'GET', ''],
    [302, 'GET', ''],
    [303, 'GET', ''],
    [307, 'POST', '{}'],
    [308, 'POST', '{}'],
  ])('%i legítimo: segundo salto %s con la autorización del mismo origen', async (code, method, body) => {
    const res = await post(`/r${code}`);
    expect(await res.json()).toEqual({ nombre: 'Peñón' });
    expect(seen[1]).toMatchObject({ method, body, url: '/json' });
    expect(seen[1].headers.authorization).toBe('Bearer t');
  });

  it('otro origen público: se sigue sin credenciales y con conexión vigilada en cada salto', async () => {
    expect((await post('/otro')).status).toBe(200);
    expect(h.hosts).toEqual(['api.erp.com', 'otro.com']);
    expect(h.lookups.every((l) => typeof l === 'function')).toBe(true);
    expect(seen[1].headers.authorization).toBeUndefined();
    expect(seen[1].headers['x-api-key']).toBeUndefined();
    expect(seen[1].headers.accept).toBe('application/json');
  });

  it.each(['/interno', '/claro'])('no sigue un salto a un destino no permitido (%s)', async (path) => {
    await expect(post(path)).rejects.toThrow(/redirección bloqueada/);
    expect(h.hosts).toHaveLength(1);
  });

  it('limita la cadena de saltos', async () => {
    await expect(post('/bucle')).rejects.toThrow(/demasiadas redirecciones/);
    expect(h.hosts).toHaveLength(4);
  });
});
