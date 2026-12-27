// X-Wing (ML-KEM-768 + X25519): vectores conocidos, interoperabilidad de los
// componentes contra node:crypto y rechazo de entradas manipuladas.

import { describe, expect, it } from 'vitest';
import * as nodeCrypto from 'node:crypto';
import { ml_kem768_x25519 } from '@noble/post-quantum/hybrid.js';
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';

import { decapsulate, deriveKeyPair, deriveKid, encapsulate, XWING } from '../hybrid-kem';

const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const bytes = (h: string) => new Uint8Array(Buffer.from(h, 'hex'));

/**
 * Vectores de draft-connolly-cfrg-xwing-kem (apéndice de vectores). `seed` y
 * `eseed` son la salida consecutiva de SHAKE128("") en bloques de 32 y 64
 * bytes, que es como los genera el borrador; `ss` es el secreto esperado.
 */
const KAT = [
  {
    seed: '7f9c2ba4e88f827d616045507605853ed73b8093f6efbc88eb1a6eacfa66ef26',
    eseed:
      '3cb1eea988004b93103cfb0aeefd2a686e01fa4a58e8a3639ca8a1e3f9ae57e2' +
      '35b8cc873c23dc62b8d260169afa2f75ab916a58d974918835d25e6a435085b2',
    ss: 'd2df0522128f09dd8e2c92b1e905c793d8f57a54c3da25861f10bf4ca613e384',
  },
  {
    seed: 'badfd6dfaac359a5efbb7bcc4b59d538df9a04302e10c8bc1cbf1a0b3a5120ea',
    eseed:
      '17cda7cfad765f5623474d368ccca8af0007cd9f5e4c849f167a580b14aabdef' +
      'aee7eef47cb0fca9767be1fda69419dfb927e9df07348b196691abaeb580b32d',
    ss: 'f2e86241c64d60f6649fbc6c5b7d17180b780a3f34355e64a85749949c45f150',
  },
  {
    seed: 'ef58538b8d23f87732ea63b02b4fa0f4873360e2841928cd60dd4cee8cc0d4c9',
    eseed:
      '22a96188d032675c8ac850933c7aff1533b94c834adbb69c6115bad4692d8619' +
      'f90b0cdf8a7b9c264029ac185b70b83f2801f2f4b3f70c593ea3aeeb613a7f1b',
    ss: '953f7f4e8c5b5049bdc771d1dffada0dd961477d1a2ae0988baa7ea6898d893f',
  },
];

describe('X-Wing — vectores conocidos', () => {
  it('las semillas de los vectores son el flujo SHAKE128("") del borrador', () => {
    const stream = nodeCrypto
      .createHash('shake128', { outputLength: 96 * KAT.length })
      .update('')
      .digest('hex');
    expect(KAT.map((v) => v.seed + v.eseed).join('')).toBe(stream);
  });

  it.each(KAT)('decapsula el secreto esperado (seed $seed)', ({ seed, eseed, ss }) => {
    const pair = deriveKeyPair(bytes(seed));
    // `encapsulate` del envoltorio no admite aleatoriedad externa a propósito;
    // la encapsulación determinista del vector sale de la librería.
    const sent = ml_kem768_x25519.encapsulate(pair.publicKey, bytes(eseed));
    expect(hex(sent.sharedSecret)).toBe(ss);
    expect(hex(decapsulate(sent.cipherText, bytes(seed)))).toBe(ss);
  });
});

describe('X-Wing — interoperabilidad con node:crypto', () => {
  // Prefijos DER fijos de RFC 8410 para claves X25519 en crudo.
  const x25519Private = (raw: Uint8Array) =>
    nodeCrypto.createPrivateKey({
      key: Buffer.concat([Buffer.from('302e020100300506032b656e04220420', 'hex'), raw]),
      format: 'der',
      type: 'pkcs8',
    });
  const x25519Public = (raw: Uint8Array) =>
    nodeCrypto.createPublicKey({
      key: Buffer.concat([Buffer.from('302a300506032b656e032100', 'hex'), raw]),
      format: 'der',
      type: 'spki',
    });

  it('SHA3-256(ssM ‖ ssX ‖ ctX ‖ pkX ‖ etiqueta) reconstruye el secreto', () => {
    const seed = new Uint8Array(nodeCrypto.randomBytes(32));
    const { publicKey } = deriveKeyPair(seed);
    const { encapsulation, sharedSecret } = encapsulate(publicKey);

    const expanded = nodeCrypto
      .createHash('shake256', { outputLength: 96 })
      .update(seed)
      .digest();
    const mlkem = ml_kem768.keygen(new Uint8Array(expanded.subarray(0, 64)));
    const ssM = ml_kem768.decapsulate(encapsulation.slice(0, 1088), mlkem.secretKey);
    const ctX = encapsulation.slice(1088);
    const pkX = publicKey.slice(1184);
    const ssX = nodeCrypto.diffieHellman({
      privateKey: x25519Private(expanded.subarray(64)),
      publicKey: x25519Public(ctX),
    });

    const expected = nodeCrypto
      .createHash('sha3-256')
      .update(ssM)
      .update(ssX)
      .update(ctX)
      .update(pkX)
      .update(Buffer.from('5c2e2f2f5e5c', 'hex'))
      .digest('hex');
    expect(hex(sharedSecret)).toBe(expected);
  });

  // `crypto.encapsulate/decapsulate` con ML-KEM existe desde Node 24.7.
  const native = nodeCrypto as unknown as {
    decapsulate?: (key: nodeCrypto.KeyObject, ct: Uint8Array) => Buffer;
  };
  it.skipIf(typeof native.decapsulate !== 'function')(
    'ML-KEM-768 coincide con la implementación de OpenSSL que trae Node ≥ 24',
    () => {
      const pair = nodeCrypto.generateKeyPairSync('ml-kem-768' as unknown as 'x25519');
      const spki = pair.publicKey.export({ format: 'der', type: 'spki' });
      // La clave ML-KEM-768 en crudo son los últimos 1184 bytes del SPKI.
      const raw = new Uint8Array(spki.subarray(spki.length - 1184));
      const sent = ml_kem768.encapsulate(raw);
      expect(hex(native.decapsulate!(pair.privateKey, sent.cipherText))).toBe(
        hex(sent.sharedSecret),
      );
    },
  );
});

describe('envoltorio tipado', () => {
  const seed = new Uint8Array(32).map((_, i) => i + 1);

  it('expone las longitudes de X-Wing', () => {
    const pair = deriveKeyPair(seed);
    const sent = encapsulate(pair.publicKey);
    expect(pair.publicKey).toHaveLength(XWING.publicKeyBytes);
    expect(sent.encapsulation).toHaveLength(XWING.encapsulationBytes);
    expect(sent.sharedSecret).toHaveLength(XWING.sharedSecretBytes);
    expect(hex(decapsulate(sent.encapsulation, seed))).toBe(hex(sent.sharedSecret));
  });

  it('el kid es estable, corto y depende de la clave pública', () => {
    const a = deriveKeyPair(seed);
    const b = deriveKeyPair(new Uint8Array(32).fill(9).map((v, i) => v + i));
    expect(a.kid).toBe(deriveKid(a.publicKey));
    expect(a.kid).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(deriveKeyPair(seed).kid).toBe(a.kid);
    expect(b.kid).not.toBe(a.kid);
  });

  it('dos encapsulaciones de la misma clave no comparten secreto', () => {
    const { publicKey } = deriveKeyPair(seed);
    expect(hex(encapsulate(publicKey).sharedSecret)).not.toBe(
      hex(encapsulate(publicKey).sharedSecret),
    );
  });

  it('un bit cambiado en cualquiera de las dos mitades altera el secreto', () => {
    const { publicKey } = deriveKeyPair(seed);
    const sent = encapsulate(publicKey);
    for (const position of [0, 1087, 1088, 1119]) {
      const tampered = sent.encapsulation.slice();
      tampered[position] ^= 1;
      expect(hex(decapsulate(tampered, seed))).not.toBe(hex(sent.sharedSecret));
    }
  });

  it('otra semilla no recupera el secreto', () => {
    const sent = encapsulate(deriveKeyPair(seed).publicKey);
    expect(hex(decapsulate(sent.encapsulation, new Uint8Array(32).fill(7)))).not.toBe(
      hex(sent.sharedSecret),
    );
  });

  it('rechaza longitudes incorrectas con el nombre del campo', () => {
    expect(() => deriveKeyPair(new Uint8Array(31))).toThrow(/seed.*32.*31/);
    expect(() => encapsulate(new Uint8Array(1184))).toThrow(/publicKey.*1216.*1184/);
    expect(() => decapsulate(new Uint8Array(1088), seed)).toThrow(/encapsulation.*1120.*1088/);
    expect(() => deriveKid(new Uint8Array(0))).toThrow(/publicKey/);
  });
});
