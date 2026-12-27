// ---------------------------------------------------------------------------
// Guard anti-SSRF único: rangos no públicos, nombres internos y comprobación
// de la IP resuelta en el momento de conectar.
// ---------------------------------------------------------------------------

import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';

const httpsRequest = vi.hoisted(() => vi.fn());
vi.mock('node:https', () => ({ request: httpsRequest, default: { request: httpsRequest } }));

import { isInternalHostname, isPublicIpAddress } from '../ssrf-guard';
import { assertResolvesToPublic, guardedLookup, postWithoutRedirects } from '../ssrf-fetch';
import { validateWebhookUrl } from '@/lib/api/webhooks';
import { assertSafeBaseUrl, fetchWithSafeRedirects } from '@/lib/erp/validate-base-url';

const NO_PUBLICAS_V4 = [
  '0.0.0.0',
  '10.1.2.3',
  '100.64.0.1',
  '100.127.255.254',
  '127.0.0.1',
  '169.254.10.10',
  '172.16.0.1',
  '172.31.255.254',
  '192.0.0.8',
  '192.0.2.1',
  '192.88.99.1',
  '192.168.0.1',
  '198.18.0.1',
  '198.19.255.254',
  '198.51.100.7',
  '203.0.113.7',
  '224.0.0.1',
  '239.255.255.250',
  '240.0.0.1',
  '255.255.255.255',
];

const NO_PUBLICAS_V6 = [
  '::',
  '::1',
  '::ffff:10.0.0.1',
  '::ffff:a00:1',
  '0:0:0:0:0:ffff:7f00:1',
  '::7f00:1', // IPv4-compatible
  '::ffff:0:7f00:1', // IPv4-translated
  '64:ff9b::a00:1',
  '64:ff9b:1::a00:1',
  '100::1',
  '2001::1',
  '2001:2::1',
  '2001:10::1',
  '2001:db8::1',
  '2002:a00:1::',
  '3fff::1',
  'fc00::1',
  'fd12:3456::1',
  'fe80::1',
  'fe80::1%eth0',
  'fec0::1',
  'ff02::1',
];

const PUBLICAS = [
  '1.1.1.1',
  '8.8.8.8',
  '100.63.255.255',
  '100.128.0.1',
  '172.32.0.1',
  '192.0.1.1',
  '198.17.255.255',
  '198.20.0.1',
  '223.255.255.255',
  '::ffff:8.8.8.8',
  '2606:4700:4700::1111',
  '2800:3f0:4005:400::200e',
];

describe('isPublicIpAddress', () => {
  it.each([...NO_PUBLICAS_V4, ...NO_PUBLICAS_V6])('no pública: %s', (ip) => {
    expect(isPublicIpAddress(ip)).toBe(false);
  });
  it.each(PUBLICAS)('pública: %s', (ip) => {
    expect(isPublicIpAddress(ip)).toBe(true);
  });
  it.each(['', 'abc', '1.2.3', '1.2.3.999', ':::', '1::2::3', '12345::', '1:2:3:4:5:6:7:8:9'])(
    'texto que no es una IP → falla cerrado: %s',
    (ip) => {
      expect(isPublicIpAddress(ip)).toBe(false);
    },
  );
});

describe('isInternalHostname', () => {
  it.each([
    'localhost',
    'localhost.',
    'app.localhost',
    'LOCALHOST',
    'nas.local.',
    'db.internal.',
    'x.localdomain',
    'router.home.arpa',
    'intranet',
  ])('interno: %s', (h) => expect(isInternalHostname(h)).toBe(true));
  it.each(['api.siigo.com', 'hooks.cliente.com.', 'internal.empresa.com.co'])(
    'público: %s',
    (h) => expect(isInternalHostname(h)).toBe(false),
  );
});

describe('los dos validadores de URL comparten el guard', () => {
  const urls = [
    ...NO_PUBLICAS_V4.map((ip) => `https://${ip}/x`),
    ...NO_PUBLICAS_V6.filter((ip) => !ip.includes('%')).map((ip) => `https://[${ip}]/x`),
    'https://localhost./x',
    'https://db.internal./x',
    'https://2130706433/x', // decimal → 127.0.0.1
    'https://0x7f.1/x',
  ];
  it.each(urls)('webhook y ERP rechazan %s', (url) => {
    expect(validateWebhookUrl(url).ok).toBe(false);
    expect(() => assertSafeBaseUrl(url)).toThrow();
  });
});

describe('guardedLookup — comprueba la IP que se va a conectar', () => {
  const lookup = (
    addresses: Array<{ address: string; family: number }>,
    all: boolean,
  ): Promise<{ err: Error | null; value: unknown }> =>
    new Promise((resolve) => {
      guardedLookup(async () => addresses)('hooks.cliente.com', { all }, (err, value) =>
        resolve({ err, value }),
      );
    });

  it('entrega sólo direcciones públicas', async () => {
    const pub = [{ address: '1.1.1.1', family: 4 }];
    expect(await lookup(pub, true)).toEqual({ err: null, value: pub });
    expect(await lookup(pub, false)).toEqual({ err: null, value: '1.1.1.1' });
  });

  it('una sola dirección no pública invalida la respuesta completa', async () => {
    const { err } = await lookup(
      [
        { address: '1.1.1.1', family: 4 },
        { address: '10.0.0.5', family: 4 },
      ],
      true,
    );
    expect(err).toBeInstanceOf(Error);
    expect(err?.message).not.toContain('10.0.0.5');
  });

  it('sin direcciones o con error de DNS falla', async () => {
    expect((await lookup([], true)).err).toBeInstanceOf(Error);
    const err = await new Promise<Error | null>((resolve) =>
      guardedLookup(async () => {
        throw new Error('ENOTFOUND');
      })('x.co', { all: true }, (e) => resolve(e)),
    );
    expect(err?.message).toBe('ENOTFOUND');
  });
});

describe('assertResolvesToPublic (conectores ERP)', () => {
  const url = 'https://erp.cliente.com/api';
  it('bloquea un nombre público que resuelve a red privada', async () => {
    await expect(
      assertResolvesToPublic(url, async () => [{ address: '192.168.1.4', family: 4 }]),
    ).rejects.toThrow(/red privada/);
  });
  it('acepta direcciones públicas y no convierte un fallo de DNS en bloqueo', async () => {
    await assertResolvesToPublic(url, async () => [{ address: '1.1.1.1', family: 4 }]);
    await assertResolvesToPublic(url, async () => {
      throw new Error('ENOTFOUND');
    });
  });
});

describe('postWithoutRedirects', () => {
  afterEach(() => httpsRequest.mockReset());

  function fakeRequest(status: number) {
    httpsRequest.mockImplementation((_url: URL, _opts: unknown, onRes: (r: unknown) => void) => {
      const req = new EventEmitter() as EventEmitter & { end: (b: string) => void };
      req.end = () => onRes({ statusCode: status, headers: {}, destroy: vi.fn() });
      return req;
    });
  }

  it('conecta con el lookup vigilado y no sigue redirecciones', async () => {
    fakeRequest(302);
    const signal = AbortSignal.timeout(1000);
    await expect(
      postWithoutRedirects('https://hooks.cliente.com/x', { headers: { a: 'b' }, body: 'ñ', signal }),
    ).rejects.toThrow(/redirecci/i);
    expect(httpsRequest).toHaveBeenCalledTimes(1);
    const opts = httpsRequest.mock.calls[0][1];
    expect(opts.lookup).toBeTypeOf('function');
    expect(opts.signal).toBe(signal);
    expect(opts.method).toBe('POST');
    expect(opts.headers['content-length']).toBe('2');
  });

  it('devuelve el estado HTTP', async () => {
    fakeRequest(204);
    await expect(
      postWithoutRedirects('https://hooks.cliente.com/x', { headers: {}, body: '{}' }),
    ).resolves.toEqual({ status: 204 });
  });

  it.each(['https://10.0.0.1/x', 'https://[::1]/x', 'http://hooks.cliente.com/x'])(
    'un literal no público o sin TLS no abre conexión: %s',
    async (url) => {
      await expect(postWithoutRedirects(url, { headers: {}, body: '' })).rejects.toThrow();
      expect(httpsRequest).not.toHaveBeenCalled();
    },
  );
});

describe('fetchWithSafeRedirects — credenciales entre orígenes', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function headersTrasRedirigir(location: string): Promise<Headers> {
    const f = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 307, headers: { location } }))
      .mockResolvedValueOnce(new Response('ok'));
    vi.stubGlobal('fetch', f);
    await fetchWithSafeRedirects('https://api.erp.com/a', {
      headers: { Authorization: 'Bearer t', 'X-Api-Key': 'k', Accept: 'application/json' },
    });
    return new Headers(f.mock.calls[1][1].headers);
  }

  it('mismo origen: conserva la autorización', async () => {
    expect((await headersTrasRedirigir('/a/')).get('authorization')).toBe('Bearer t');
  });

  it('otro origen: no reenvía credenciales', async () => {
    const h = await headersTrasRedirigir('https://otro.com/a');
    expect(h.get('authorization')).toBeNull();
    expect(h.get('x-api-key')).toBeNull();
    expect(h.get('accept')).toBe('application/json');
  });
});
