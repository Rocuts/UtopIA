// ---------------------------------------------------------------------------
// Salida HTTP hacia destinos que elige un tercero (sólo servidor).
//
// Validar el nombre del host no basta: el DNS lo controla quien registra la
// URL. Aquí la resolución y la conexión son el MISMO paso — `node:https` recibe
// un `lookup` que entrega únicamente direcciones ya comprobadas, así que la IP
// validada es la IP a la que se conecta. `node:https` no sigue redirecciones.
// ---------------------------------------------------------------------------

import { lookup as dnsLookup } from 'node:dns/promises';
import { request } from 'node:https';

import { isIpLiteral, isPublicHost, isPublicIpAddress, normalizeHostname } from './ssrf-guard';

export interface ResolvedAddress {
  address: string;
  family: number;
}

type Resolver = (hostname: string) => Promise<ResolvedAddress[]>;

const BLOCKED_MESSAGE = 'El host apunta a una red privada o local.';

const systemResolver: Resolver = (hostname) => dnsLookup(hostname, { all: true });

/** Resuelve el host y exige que TODAS sus direcciones sean públicas. */
async function resolvePublic(hostname: string, resolve: Resolver): Promise<ResolvedAddress[]> {
  const addresses = await resolve(hostname);
  if (addresses.length === 0 || !addresses.every((a) => isPublicIpAddress(a.address))) {
    throw new Error(BLOCKED_MESSAGE);
  }
  return addresses;
}

/**
 * Comprobación previa para clientes que usan `fetch` global (conectores ERP):
 * lanza si el host resuelve a alguna dirección no pública. Un fallo de DNS no
 * es un bloqueo: la conexión posterior dará su propio error.
 */
export async function assertResolvesToPublic(
  rawUrl: string,
  resolve: Resolver = systemResolver,
): Promise<void> {
  const hostname = normalizeHostname(new URL(rawUrl).hostname);
  if (isIpLiteral(hostname)) {
    if (!isPublicIpAddress(hostname)) throw new Error(BLOCKED_MESSAGE);
    return;
  }
  const addresses = await resolve(hostname).catch(() => []);
  if (!addresses.every((a) => isPublicIpAddress(a.address))) throw new Error(BLOCKED_MESSAGE);
}

/** `lookup` para `node:net`/`node:https` que sólo entrega IPs públicas. */
export function guardedLookup(resolve: Resolver = systemResolver) {
  return (
    hostname: string,
    options: { all?: boolean },
    callback: (
      err: NodeJS.ErrnoException | null,
      address: string | ResolvedAddress[],
      family?: number,
    ) => void,
  ): void => {
    resolvePublic(hostname, resolve).then(
      (addresses) =>
        options.all
          ? callback(null, addresses)
          : callback(null, addresses[0].address, addresses[0].family),
      (err: NodeJS.ErrnoException) => callback(err, []),
    );
  };
}

export interface PostInit {
  headers: Record<string, string>;
  body: string;
  signal?: AbortSignal;
}

/**
 * POST a una URL https elegida por un tercero. Rechaza literales no públicos,
 * nombres internos, IPs resueltas no públicas y cualquier redirección. El
 * cuerpo de la respuesta se descarta sin leerlo.
 */
export function postWithoutRedirects(rawUrl: string, init: PostInit): Promise<{ status: number }> {
  return new Promise((resolve, reject) => {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' || !isPublicHost(url.hostname)) {
      reject(new Error(BLOCKED_MESSAGE));
      return;
    }
    const req = request(
      url,
      {
        method: 'POST',
        agent: false,
        lookup: guardedLookup(),
        signal: init.signal,
        headers: {
          ...init.headers,
          'content-length': String(Buffer.byteLength(init.body)),
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        res.destroy();
        if (status >= 300 && status < 400) {
          reject(new Error('El destino respondió con una redirección y no se siguen redirecciones.'));
          return;
        }
        resolve({ status });
      },
    );
    req.on('error', reject);
    req.end(init.body);
  });
}
