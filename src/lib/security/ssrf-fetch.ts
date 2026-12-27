// ---------------------------------------------------------------------------
// Salida HTTP hacia destinos que elige un tercero (sólo servidor).
//
// Validar el nombre del host no basta: el DNS lo controla quien registra la
// URL. Aquí la resolución y la conexión son el MISMO paso — `node:https` recibe
// un `lookup` que entrega únicamente direcciones ya comprobadas, así que la IP
// validada es la IP a la que se conecta. `node:https` no sigue redirecciones.
// ---------------------------------------------------------------------------

import { lookup as dnsLookup } from 'node:dns/promises';
import type { IncomingMessage } from 'node:http';
import { request } from 'node:https';
import { pipeline, Readable } from 'node:stream';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';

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
 * Comprobación previa para responder con un mensaje claro antes de llamar al
 * proveedor (rutas ERP). La garantía la da `fetchPublic` al conectar; aquí un
 * fallo de DNS no es un bloqueo, porque la conexión dará su propio error.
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

/** Estados cuya respuesta no admite cuerpo (`new Response` lanza si lo lleva). */
const NULL_BODY_STATUS = new Set([204, 205, 304]);

function decodedBody(res: IncomingMessage): Readable {
  const encoding = (res.headers['content-encoding'] ?? '').trim().toLowerCase();
  const decoder =
    encoding === 'gzip' || encoding === 'x-gzip'
      ? createGunzip()
      : encoding === 'deflate'
        ? createInflate()
        : encoding === 'br'
          ? createBrotliDecompress()
          : null;
  // `pipeline` propaga un corte de la conexión como error de lectura del cuerpo.
  return decoder ? pipeline(res, decoder, () => undefined) : res;
}

function toResponse(res: IncomingMessage, method: string): Response {
  const status = res.statusCode ?? 0;
  const headers = new Headers();
  for (let i = 0; i < res.rawHeaders.length; i += 2) {
    headers.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
  }
  const init = { status, statusText: res.statusMessage, headers };
  if (method === 'HEAD' || NULL_BODY_STATUS.has(status)) {
    res.resume();
    return new Response(null, init);
  }
  return new Response(Readable.toWeb(decodedBody(res)) as ReadableStream<Uint8Array>, init);
}

/**
 * Equivalente a `fetch(url, { redirect: 'manual' })` para una URL https que
 * eligió un tercero, con la misma conexión vigilada que los webhooks: sólo se
 * abre hacia direcciones públicas. Una redirección se devuelve tal cual; quien
 * llama decide si la sigue y vuelve a pasar por aquí en cada salto.
 *
 * Como `fetch`, un fallo de red es `TypeError('fetch failed')` con la causa en
 * `cause`, y una cancelación conserva su `AbortError`.
 */
export async function fetchPublic(rawUrl: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(rawUrl);
  if (url.protocol !== 'https:' || !isPublicHost(url.hostname)) throw new Error(BLOCKED_MESSAGE);

  // `Request` normaliza método, cabeceras y cuerpo igual que `fetch`.
  const req = new Request(url, { ...init, redirect: 'manual' });
  const body = Buffer.from(await req.arrayBuffer());
  const headers: Record<string, string> = {
    accept: '*/*',
    'accept-encoding': 'gzip, deflate, br',
    'user-agent': 'node',
    ...Object.fromEntries(req.headers),
  };
  if (body.length > 0 || (req.method !== 'GET' && req.method !== 'HEAD')) {
    headers['content-length'] = String(body.length);
  }

  return new Promise((resolve, reject) => {
    const outgoing = request(
      url,
      {
        method: req.method,
        agent: false,
        lookup: guardedLookup(),
        signal: init.signal ?? undefined,
        headers,
      },
      (res) => {
        try {
          resolve(toResponse(res, req.method));
        } catch (err) {
          res.destroy();
          reject(new TypeError('fetch failed', { cause: err }));
        }
      },
    );
    outgoing.on('error', (err) =>
      reject(err.name === 'AbortError' ? err : new TypeError('fetch failed', { cause: err })),
    );
    outgoing.end(body);
  });
}
