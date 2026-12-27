/**
 * X-Wing: encapsulación híbrida ML-KEM-768 + X25519.
 *
 * Envoltorio tipado de `ml_kem768_x25519` de `@noble/post-quantum`; aquí no hay
 * criptografía propia. En la fuente de la librería (0.8.1) esa constante es:
 *   - semilla de 32 bytes expandida con SHAKE-256;
 *   - secreto = SHA3-256(ssM ‖ ssX ‖ ctX ‖ pkX ‖ `\.//^\`), 32 bytes;
 * es decir, X-Wing (draft-connolly-cfrg-xwing-kem). Las pruebas lo fijan con
 * los vectores del borrador y rehaciendo el combinador con `node:crypto`.
 *
 * Una encapsulación manipulada NO lanza: ML-KEM responde con un secreto
 * pseudoaleatorio (rechazo implícito) y el fallo aparece en el tag de GCM.
 */

import { createHash } from 'node:crypto';

import { ml_kem768_x25519 } from '@noble/post-quantum/hybrid.js';

export const XWING = {
  seedBytes: 32,
  publicKeyBytes: 1216,
  encapsulationBytes: 1120,
  sharedSecretBytes: 32,
  /** 72 bits ⇒ 12 caracteres base64url exactos, sin bits sobrantes. */
  kidBytes: 9,
} as const;

const KID_DOMAIN = 'utopia/vault/kid/xwing\0';

export interface HybridKeyPair {
  publicKey: Uint8Array;
  /** Identificador público y corto de la clave; no es secreto. */
  kid: string;
}

export interface Encapsulation {
  encapsulation: Uint8Array;
  sharedSecret: Uint8Array;
}

function assertLength(name: string, value: Uint8Array, expected: number): void {
  if (!(value instanceof Uint8Array) || value.length !== expected) {
    throw new Error(
      `[hybrid-kem] ${name}: expected ${expected} bytes, got ${value?.length ?? 'none'}`,
    );
  }
}

export function deriveKid(publicKey: Uint8Array): string {
  assertLength('publicKey', publicKey, XWING.publicKeyBytes);
  return createHash('sha256')
    .update(KID_DOMAIN)
    .update(publicKey)
    .digest()
    .subarray(0, XWING.kidBytes)
    .toString('base64url');
}

/** La clave privada de X-Wing ES la semilla; sólo hay que derivar la pública. */
export function deriveKeyPair(seed: Uint8Array): HybridKeyPair {
  assertLength('seed', seed, XWING.seedBytes);
  const publicKey = ml_kem768_x25519.getPublicKey(seed);
  return { publicKey, kid: deriveKid(publicKey) };
}

/** Encapsula con aleatoriedad del sistema; no admite aleatoriedad externa. */
export function encapsulate(publicKey: Uint8Array): Encapsulation {
  assertLength('publicKey', publicKey, XWING.publicKeyBytes);
  const { cipherText, sharedSecret } = ml_kem768_x25519.encapsulate(publicKey);
  return { encapsulation: cipherText, sharedSecret };
}

export function decapsulate(encapsulation: Uint8Array, seed: Uint8Array): Uint8Array {
  assertLength('encapsulation', encapsulation, XWING.encapsulationBytes);
  assertLength('seed', seed, XWING.seedBytes);
  return ml_kem768_x25519.decapsulate(encapsulation, seed);
}
