import { createPublicKey, verify as nodeVerify } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ed25519 } from '@noble/curves/ed25519.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import {
  HYBRID_SIGNATURE_ALG,
  decodePublicKey,
  encodePublicKey,
  generateSigningSeed,
  getActiveSigner,
  getPublishedKeys,
  keyPairFromSeed,
  verifyHybrid,
} from '../hybrid-signature';

// Semillas de prueba: nunca se usan fuera de este archivo.
const SEED_A = Buffer.from(Array.from({ length: 32 }, (_, i) => i)).toString('base64');
const SEED_B = Buffer.from(Array.from({ length: 32 }, (_, i) => 255 - i)).toString('base64');
const CTX = 'prueba.v1';
const MSG = new TextEncoder().encode('{"reportId":"x"}');

const pairA = keyPairFromSeed(SEED_A);
const pairB = keyPairFromSeed(SEED_B);
const flip = (b64: string) => {
  const bytes = Buffer.from(b64, 'base64url');
  bytes[10] ^= 1;
  return bytes.toString('base64url');
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('firma híbrida Ed25519 + ML-DSA-65', () => {
  it('firma y verifica; las claves y el kid son deterministas para la semilla', () => {
    const sig = pairA.sign(MSG, CTX);
    expect(sig.alg).toBe(HYBRID_SIGNATURE_ALG);
    expect(verifyHybrid(sig, MSG, CTX, pairA.publicKey)).toBe(true);
    expect(keyPairFromSeed(SEED_A).publicKey).toEqual(pairA.publicKey);
    expect(pairA.publicKey.kid).toMatch(/^[0-9a-f]{32}$/);
    expect(pairB.publicKey.kid).not.toBe(pairA.publicKey.kid);
  });

  it('exige las DOS firmas: ninguna sola basta (downgrade)', () => {
    const good = pairA.sign(MSG, CTX);
    const other = pairB.sign(MSG, CTX);
    for (const forged of [
      { ...good, ed25519: other.ed25519 },
      { ...good, mlDsa65: other.mlDsa65 },
      { ...good, ed25519: flip(good.ed25519) },
      { ...good, mlDsa65: flip(good.mlDsa65) },
      { ...good, ed25519: '' },
      { ...good, mlDsa65: '' },
      { ...good, mlDsa65: good.ed25519 },
      { ...good, alg: 'Ed25519' as typeof good.alg },
      { ...good, mlDsa65: undefined as unknown as string },
    ]) {
      expect(verifyHybrid(forged, MSG, CTX, pairA.publicKey)).toBe(false);
    }
  });

  it('no verifica otro mensaje, otro contexto ni otra clave', () => {
    const sig = pairA.sign(MSG, CTX);
    expect(verifyHybrid(sig, new TextEncoder().encode('{"reportId":"y"}'), CTX, pairA.publicKey)).toBe(false);
    expect(verifyHybrid(sig, MSG, 'prueba.v2', pairA.publicKey)).toBe(false);
    expect(verifyHybrid(sig, MSG, CTX, pairB.publicKey)).toBe(false);
    // Una clave mezclada (Ed25519 de A, ML-DSA de B) con el kid de A tampoco.
    expect(verifyHybrid(sig, MSG, CTX, { ...pairA.publicKey, mlDsa65: pairB.publicKey.mlDsa65 })).toBe(false);
  });

  it('las firmas sueltas no valen sobre el mensaje sin el dominio híbrido', () => {
    const sig = pairA.sign(MSG, CTX);
    const ed = new Uint8Array(Buffer.from(sig.ed25519, 'base64url'));
    const ml = new Uint8Array(Buffer.from(sig.mlDsa65, 'base64url'));
    expect(ed25519.verify(ed, MSG, pairA.publicKey.ed25519)).toBe(false);
    expect(ml_dsa65.verify(ml, MSG, pairA.publicKey.mlDsa65)).toBe(false);
  });

  it('rechaza codificaciones base64url no canónicas (sin maleabilidad del texto)', () => {
    const sig = pairA.sign(MSG, CTX);
    expect(verifyHybrid({ ...sig, ed25519: `${sig.ed25519}==` }, MSG, CTX, pairA.publicKey)).toBe(false);
    expect(verifyHybrid({ ...sig, ed25519: ` ${sig.ed25519}` }, MSG, CTX, pairA.publicKey)).toBe(false);
  });

  it('interoperabilidad: OpenSSL (node:crypto) verifica la firma Ed25519 sobre los bytes documentados', () => {
    const sig = pairA.sign(MSG, CTX);
    const framed = Buffer.concat([
      Buffer.from('utopia.hybrid-sig.ed25519+ml-dsa-65.v1\0'),
      Buffer.from([CTX.length]),
      Buffer.from(CTX),
      Buffer.from(MSG),
    ]);
    const key = createPublicKey({
      key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(pairA.publicKey.ed25519).toString('base64url') },
      format: 'jwk',
    });
    expect(nodeVerify(null, framed, key, Buffer.from(sig.ed25519, 'base64url'))).toBe(true);
  });

  it('las claves públicas viajan en una línea y conservan el kid', () => {
    const text = encodePublicKey(pairA.publicKey);
    expect(decodePublicKey(text)).toEqual(pairA.publicKey);
    expect(decodePublicKey(text.slice(0, -4))).toBeNull();
    expect(decodePublicKey('x')).toBeNull();
  });
});

describe('llavero del entorno', () => {
  it('sin semilla no hay firmante ni claves publicadas', () => {
    vi.stubEnv('UTOPIA_SIGNING_SEED', '');
    vi.stubEnv('UTOPIA_SIGNING_PUBLIC_KEYS_PREV', '');
    expect(getActiveSigner()).toBeNull();
    expect(getPublishedKeys()).toEqual([]);
  });

  it('una semilla mal formada no firma y el aviso no filtra su valor', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const bad of ['no-es-base64!', SEED_A.slice(0, 20), Buffer.alloc(32).toString('base64')]) {
      vi.stubEnv('UTOPIA_SIGNING_SEED', bad);
      expect(getActiveSigner()).toBeNull();
      expect(log.mock.calls.flat().join(' ')).not.toContain(bad);
    }
    expect(log).toHaveBeenCalledTimes(3);
  });

  it('acepta el salto de línea que añade pegar el valor en un panel', () => {
    vi.stubEnv('UTOPIA_SIGNING_SEED', `${SEED_A}\n`);
    expect(getActiveSigner()?.publicKey.kid).toBe(pairA.publicKey.kid);
  });

  it('publica la activa y las retiradas, sin duplicar y descartando entradas inválidas', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('UTOPIA_SIGNING_SEED', SEED_A);
    vi.stubEnv(
      'UTOPIA_SIGNING_PUBLIC_KEYS_PREV',
      `${encodePublicKey(pairB.publicKey)}, basura\n${encodePublicKey(pairA.publicKey)}`,
    );
    expect(getPublishedKeys().map((k) => [k.kid, k.status])).toEqual([
      [pairA.publicKey.kid, 'active'],
      [pairB.publicKey.kid, 'retired'],
    ]);
  });

  it('generateSigningSeed produce una semilla utilizable y distinta cada vez', () => {
    const a = generateSigningSeed();
    expect(Buffer.from(a, 'base64')).toHaveLength(32);
    expect(generateSigningSeed()).not.toBe(a);
    expect(() => keyPairFromSeed(a)).not.toThrow();
  });
});
