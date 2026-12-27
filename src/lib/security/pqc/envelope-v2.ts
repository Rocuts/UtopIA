/**
 * Sobre v2 del vault. Funciones puras: reciben las claves, no leen el entorno.
 *
 *   v2:xwing-a256gcm:<kid>:<encap>:<iv>:<tag>:<ct>      (base64url sin relleno)
 *
 *   ss  = X-Wing(clave pública)                          — nuevo por registro
 *   DEK = HKDF-SHA-512(ikm  = ss ‖ UTOPIA_VAULT_KEY,
 *                      salt = vacío,
 *                      info = etiqueta ‖ kid ‖ encap,  L = 32)
 *   ct  = AES-256-GCM(DEK, iv, AAD = versión, algoritmo, kid, contexto)
 *
 * `ss` y la clave miden 32 bytes fijos, así que la concatenación no es ambigua.
 * Derivar de AMBOS hace que v2 no dependa sólo de X-Wing: con un fallo en
 * ML-KEM, X25519 o la librería queda la misma clave simétrica que protege v1.
 *
 * Se usa el HKDF de `@noble/hashes` porque `crypto.hkdfSync` limita `info` a
 * 1024 bytes y la encapsulación mide 1120. Una prueba lo reproduce con
 * `createHmac` de Node.
 */

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import { hkdf } from '@noble/hashes/hkdf.js';
import { sha512 } from '@noble/hashes/sha2.js';

import { decapsulate, encapsulate, XWING, type HybridKeyPair } from './hybrid-kem';

export const V2_VERSION = 'v2';
export const V2_ALGO = 'xwing-a256gcm';
export const V2_SEGMENTS = 7;
const DEK_LABEL = 'utopia/vault/v2/xwing-a256gcm/dek';

const IV_BYTES = 12;
const TAG_BYTES = 16;
const DEK_BYTES = 32;

/**
 * Lugar al que pertenece un secreto. Se autentica (no se guarda en el sobre):
 * un sobre copiado a otra fila, tabla o espacio de trabajo no descifra.
 */
export interface VaultContext {
  table: string;
  workspaceId: string;
  /** Identidad estable de la fila dentro de la tabla (id o proveedor). */
  record: string;
}

export interface EnvelopeV2 {
  kid: string;
  encapsulation: Buffer;
  iv: Buffer;
  tag: Buffer;
  ciphertext: Buffer;
}

/**
 * AAD con cada campo precedido por su longitud (uint32 BE), de modo que mover
 * un carácter de un campo a otro cambia los bytes. El número de campos separa
 * «sin contexto» de «contexto con cadenas vacías».
 */
export function encodeAad(kid: string, context?: VaultContext): Buffer {
  const fields = [V2_VERSION, V2_ALGO, kid];
  if (context) fields.push(context.table, context.workspaceId, context.record);
  const parts: Buffer[] = [uint32(fields.length)];
  for (const field of fields) {
    const bytes = Buffer.from(field, 'utf8');
    parts.push(uint32(bytes.length), bytes);
  }
  return Buffer.concat(parts);
}

function uint32(n: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function deriveDek(
  sharedSecret: Uint8Array,
  vaultKey: Uint8Array,
  kid: string,
  encapsulation: Uint8Array,
): Uint8Array {
  const ikm = Buffer.concat([sharedSecret, vaultKey]);
  const info = Buffer.concat([
    Buffer.from(DEK_LABEL, 'utf8'),
    Buffer.from(kid, 'base64url'),
    encapsulation,
  ]);
  try {
    return hkdf(sha512, ikm, undefined, info, DEK_BYTES);
  } finally {
    ikm.fill(0);
  }
}

export function sealV2(
  plaintext: string,
  recipient: HybridKeyPair,
  vaultKey: Uint8Array,
  context?: VaultContext,
): string {
  const { encapsulation, sharedSecret } = encapsulate(recipient.publicKey);
  const dek = deriveDek(sharedSecret, vaultKey, recipient.kid, encapsulation);
  // Borrado de mejor esfuerzo: JS no garantiza que no queden copias.
  sharedSecret.fill(0);
  try {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', dek, iv, { authTagLength: TAG_BYTES });
    cipher.setAAD(encodeAad(recipient.kid, context));
    const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return [
      V2_VERSION,
      V2_ALGO,
      recipient.kid,
      Buffer.from(encapsulation).toString('base64url'),
      iv.toString('base64url'),
      cipher.getAuthTag().toString('base64url'),
      ct.toString('base64url'),
    ].join(':');
  } finally {
    dek.fill(0);
  }
}

/** `Buffer.from` ignora caracteres ajenos; aquí sólo vale la forma canónica. */
function decodeSegment(name: string, value: string, expectedBytes?: number): Buffer {
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.toString('base64url') !== value) {
    throw new Error(`[vault] envelope: malformed ${name} (not canonical base64url)`);
  }
  if (expectedBytes !== undefined && bytes.length !== expectedBytes) {
    throw new Error(
      `[vault] envelope: malformed ${name} (expected ${expectedBytes} bytes, got ${bytes.length})`,
    );
  }
  return bytes;
}

export function parseV2(envelope: string): EnvelopeV2 {
  const segments = envelope.split(':');
  if (segments.length !== V2_SEGMENTS) {
    throw new Error(
      `[vault] envelope: malformed segments (expected ${V2_SEGMENTS}, got ${segments.length})`,
    );
  }
  const [, , kid, encap, iv, tag, ct] = segments;
  decodeSegment('kid', kid, XWING.kidBytes);
  return {
    kid,
    encapsulation: decodeSegment('encapsulation', encap, XWING.encapsulationBytes),
    iv: decodeSegment('iv', iv, IV_BYTES),
    tag: decodeSegment('tag', tag, TAG_BYTES),
    ciphertext: decodeSegment('ciphertext', ct),
  };
}

/**
 * Descifra con la semilla ya elegida por `kid`. `vaultKeys` se prueban en orden
 * porque el sobre no identifica la clave simétrica; devuelve cuál sirvió.
 */
export function openV2(
  envelope: EnvelopeV2,
  seed: Uint8Array,
  vaultKeys: ReadonlyArray<Uint8Array>,
  context?: VaultContext,
): { plaintext: string; keyIndex: number } {
  const aad = encodeAad(envelope.kid, context);
  const sharedSecret = decapsulate(envelope.encapsulation, seed);
  try {
    for (let keyIndex = 0; keyIndex < vaultKeys.length; keyIndex++) {
      const dek = deriveDek(sharedSecret, vaultKeys[keyIndex], envelope.kid, envelope.encapsulation);
      try {
        const decipher = createDecipheriv('aes-256-gcm', dek, envelope.iv, {
          authTagLength: TAG_BYTES,
        });
        decipher.setAAD(aad);
        decipher.setAuthTag(envelope.tag);
        const plaintext = Buffer.concat([decipher.update(envelope.ciphertext), decipher.final()]);
        return { plaintext: plaintext.toString('utf8'), keyIndex };
      } catch {
        // Tag no válido con esta clave: se intenta la siguiente.
      } finally {
        dek.fill(0);
      }
    }
  } finally {
    sharedSecret.fill(0);
  }
  throw new Error(
    '[vault] envelope: authentication failed (wrong key, wrong context or tampered data)',
  );
}
