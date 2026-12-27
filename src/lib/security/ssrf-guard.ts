// ---------------------------------------------------------------------------
// Guard anti-SSRF único (webhooks del API v1 y conectores ERP).
//
// Módulo PURO: aritmética de rangos IP y nombres de host. No importa `node:*`
// ni `server-only` a propósito: los conectores ERP entran en el grafo del
// bundle de navegador (ver `src/lib/erp/validate-base-url.ts`). La comprobación
// de la IP en el momento de conectar vive en `ssrf-fetch.ts` (sólo servidor).
//
// Rangos: registros IANA «Special-Purpose Address» de IPv4 e IPv6. Todo lo que
// no se pueda interpretar como dirección pública se trata como no pública.
// ---------------------------------------------------------------------------

/** [red, bits de prefijo] — IPv4 no enrutable públicamente. */
const NON_PUBLIC_V4: ReadonlyArray<readonly [string, number]> = [
  ['0.0.0.0', 8], // «esta red»
  ['10.0.0.0', 8], // privada
  ['100.64.0.0', 10], // CGNAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local / metadatos
  ['172.16.0.0', 12], // privada
  ['192.0.0.0', 24], // asignaciones IETF
  ['192.0.2.0', 24], // documentación
  ['192.88.99.0', 24], // relé 6to4 (obsoleto)
  ['192.168.0.0', 16], // privada
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentación
  ['203.0.113.0', 24], // documentación
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reservado y broadcast
];

/** Excepciones dentro de 2000::/3 (lo único enrutable en IPv6). */
const NON_PUBLIC_V6: ReadonlyArray<readonly [string, number]> = [
  ['2001::', 23], // asignaciones IETF: Teredo, benchmarking, ORCHID
  ['2001:db8::', 32], // documentación
  ['2002::', 16], // 6to4: incrusta una IPv4
  ['3fff::', 20], // documentación
];

function parseIpv4(text: string): number[] | null {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(text)) return null;
  const octets = text.split('.').map(Number);
  return octets.every((o) => o <= 255) ? octets : null;
}

/** Los 16 bytes de una IPv6 (admite `::` y sufijo IPv4), o null. */
function parseIpv6(text: string): number[] | null {
  let source = text.toLowerCase().replace(/%.*$/, '');
  const lastColon = source.lastIndexOf(':');
  if (lastColon < 0) return null;
  if (source.includes('.')) {
    const v4 = parseIpv4(source.slice(lastColon + 1));
    if (!v4) return null;
    const hex = (hi: number, lo: number) => ((hi << 8) | lo).toString(16);
    source = `${source.slice(0, lastColon + 1)}${hex(v4[0], v4[1])}:${hex(v4[2], v4[3])}`;
  }
  const halves = source.split('::');
  if (halves.length > 2) return null;
  const groups = (part: string) => (part === '' ? [] : part.split(':'));
  const head = groups(halves[0]);
  const tail = halves.length === 2 ? groups(halves[1]) : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const all = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...tail];
  if (!all.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return all.flatMap((g) => {
    const n = parseInt(g, 16);
    return [n >> 8, n & 0xff];
  });
}

function inRange(bytes: number[], network: number[], prefix: number): boolean {
  for (let bit = 0; bit < prefix; bit += 8) {
    const i = bit / 8;
    const width = Math.min(8, prefix - bit);
    const mask = (0xff << (8 - width)) & 0xff;
    if ((bytes[i] & mask) !== (network[i] & mask)) return false;
  }
  return true;
}

function isPublicV4(octets: number[]): boolean {
  return !NON_PUBLIC_V4.some(([net, bits]) => inRange(octets, parseIpv4(net)!, bits));
}

/**
 * `true` sólo si el texto es una dirección IP enrutable en Internet. Una IPv4
 * mapeada (`::ffff:a.b.c.d`) se juzga por la IPv4 que lleva dentro; las demás
 * formas que incrustan IPv4 (compatible, NAT64, 6to4, Teredo) se rechazan.
 */
export function isPublicIpAddress(address: string): boolean {
  const v4 = parseIpv4(address);
  if (v4) return isPublicV4(v4);
  const v6 = parseIpv6(address);
  if (!v6) return false;
  if (inRange(v6, parseIpv6('::ffff:0:0')!, 96)) return isPublicV4(v6.slice(12));
  if (!inRange(v6, parseIpv6('2000::')!, 3)) return false;
  return !NON_PUBLIC_V6.some(([net, bits]) => inRange(v6, parseIpv6(net)!, bits));
}

/** Host de una URL sin corchetes IPv6, sin punto(s) final(es) y en minúsculas. */
export function normalizeHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
}

/** Literal IP (v4 o v6) tras normalizar. */
export function isIpLiteral(hostname: string): boolean {
  const h = normalizeHostname(hostname);
  return h.includes(':') || parseIpv4(h) !== null;
}

const INTERNAL_SUFFIXES = ['localhost', 'local', 'internal', 'localdomain', 'home.arpa'];

/** Nombres que nunca designan un destino público (incluye los de una sola etiqueta). */
export function isInternalHostname(hostname: string): boolean {
  const h = normalizeHostname(hostname);
  if (isIpLiteral(h)) return false;
  if (!h.includes('.')) return true;
  return INTERNAL_SUFFIXES.some((s) => h === s || h.endsWith(`.${s}`));
}

/** Host admisible como destino: nombre público o literal IP pública. */
export function isPublicHost(hostname: string): boolean {
  const h = normalizeHostname(hostname);
  return isIpLiteral(h) ? isPublicIpAddress(h) : !isInternalHostname(h);
}
