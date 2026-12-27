/**
 * Vault de secretos en reposo: credenciales ERP, secretos de webhook y balances
 * del API.
 *
 * Formatos
 * --------
 *   v1  `v1:gcm:<iv>:<tag>:<ct>`
 *       AES-256-GCM con `UTOPIA_VAULT_KEY`. Sin contexto autenticado.
 *   v2  `v2:xwing-a256gcm:<kid>:<encap>:<iv>:<tag>:<ct>`
 *       AES-256-GCM con una clave por registro derivada de X-Wing
 *       (ML-KEM-768 + X25519) Y de `UTOPIA_VAULT_KEY`; ata el sobre a su fila
 *       mediante un contexto autenticado. Detalle en `pqc/envelope-v2.ts`.
 *
 * AES-256 ya resiste a Grover, así que v1 no está roto. v2 añade clave por
 * registro, contexto, separación de claves y agilidad criptográfica; ver
 * docs/security/CRIPTOGRAFIA_POSCUANTICA.md.
 *
 * Claves (32 bytes en base64)
 * ---------------------------
 *   UTOPIA_VAULT_KEY           obligatoria.
 *   UTOPIA_VAULT_KEY_PREV      sólo durante una rotación.
 *   UTOPIA_VAULT_PQ_SEED       opcional: con ella se escribe v2, sin ella v1.
 *   UTOPIA_VAULT_PQ_SEED_PREV  sólo durante una rotación o para retirar v2.
 *   Generación: `npx tsx scripts/generate-pqc-keys.ts`.
 *
 * El texto en claro y las claves nunca se registran ni aparecen en errores.
 */

import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

import {
  openV2,
  parseV2,
  sealV2,
  V2_ALGO,
  V2_SEGMENTS,
  V2_VERSION,
  type VaultContext,
} from './pqc/envelope-v2';
import { deriveKeyPair } from './pqc/hybrid-kem';

export type { VaultContext } from './pqc/envelope-v2';

const V1_VERSION = 'v1';
const V1_ALGO = 'gcm';
const V1_SEGMENTS = 5;
const KEY_ENV = 'UTOPIA_VAULT_KEY';
const KEY_PREV_ENV = 'UTOPIA_VAULT_KEY_PREV';
const PQ_SEED_ENV = 'UTOPIA_VAULT_PQ_SEED';
const PQ_SEED_PREV_ENV = 'UTOPIA_VAULT_PQ_SEED_PREV';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

export type VaultFormat = 'v1' | 'v2';

export interface DecryptedSecret {
  plaintext: string;
  /** `'prev'` si hizo falta la clave simétrica o la semilla anterior. */
  keyVersion: 'current' | 'prev';
  format: VaultFormat;
}

// ---------------------------------------------------------------------------
// Internal key loading
// ---------------------------------------------------------------------------

function loadKey(envName: string, required: boolean): Buffer | null {
  const raw = process.env[envName];
  if (!raw) {
    if (required) {
      throw new Error(
        `[vault] ${envName} is not set. ` +
          `Generate one with: node -e "console.log(crypto.randomBytes(32).toString('base64'))"`,
      );
    }
    return null;
  }
  const buf = Buffer.from(raw, 'base64');
  if (buf.length !== KEY_BYTES) {
    throw new Error(
      `[vault] ${envName} decoded to ${buf.length} bytes but expected ${KEY_BYTES} (256 bits). ` +
        `Re-generate: node -e "console.log(crypto.randomBytes(32).toString('base64'))"`,
    );
  }
  return buf;
}

/**
 * Semilla X-Wing, o `null` si la variable no está. A diferencia de `loadKey`
 * exige base64 canónico: `Buffer.from` descarta caracteres ajenos, y una semilla
 * leída a medias cifraría con una clave distinta de la que el operador guardó.
 */
function loadSeed(envName: string): Buffer | null {
  const raw = process.env[envName];
  if (!raw) return null;
  const value = raw.trim();
  const seed = Buffer.from(value, 'base64');
  const canonical = seed.toString('base64') === value;
  if (!canonical || seed.length !== KEY_BYTES || seed.every((b) => b === seed[0])) {
    throw new Error(
      `[vault] ${envName} is malformed: expected ${KEY_BYTES} random bytes in standard base64. ` +
        'Generate one with: npx tsx scripts/generate-pqc-keys.ts',
    );
  }
  return seed;
}

// ---------------------------------------------------------------------------
// v1 — AES-256-GCM con la clave del vault
// ---------------------------------------------------------------------------

function sealV1(key: Buffer, plaintext: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return [
    V1_VERSION,
    V1_ALGO,
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    encrypted.toString('base64url'),
  ].join(':');
}

function openV1(key: Buffer, envelope: string): string {
  const [, , ivB64, tagB64, ctB64] = envelope.split(':');
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new Error('[vault] envelope: malformed iv or tag length');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(Buffer.from(ctB64, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

// ---------------------------------------------------------------------------
// Formato
// ---------------------------------------------------------------------------

function detectFormat(envelope: string): VaultFormat {
  const segments = envelope.split(':');
  const [version, algo] = segments;
  if (version === V2_VERSION && algo === V2_ALGO) return 'v2'; // parseV2 valida el resto

  if (segments.length !== V1_SEGMENTS) {
    throw new Error(
      `[vault] envelope: malformed segments (expected ${V1_SEGMENTS}, got ${segments.length})`,
    );
  }
  if (version === V2_VERSION) {
    throw new Error(`[vault] envelope: unknown version/algorithm pair '${version}:${algo}'`);
  }
  if (version !== V1_VERSION) {
    throw new Error(`[vault] envelope: unknown version '${version}'`);
  }
  if (algo !== V1_ALGO) {
    throw new Error(`[vault] envelope: unknown algorithm '${algo}'`);
  }
  return 'v1';
}

/** Elige la semilla por `kid`; nunca descifra a ciegas con todas. */
function seedForKid(
  kid: string,
  allowPrev: boolean,
): { seed: Buffer; keyVersion: 'current' | 'prev' } {
  const current = loadSeed(PQ_SEED_ENV);
  if (current && deriveKeyPair(current).kid === kid) {
    return { seed: current, keyVersion: 'current' };
  }
  if (allowPrev) {
    const prev = loadSeed(PQ_SEED_PREV_ENV);
    if (prev && deriveKeyPair(prev).kid === kid) return { seed: prev, keyVersion: 'prev' };
  }
  throw new Error(
    `[vault] envelope: kid '${kid}' is unknown; it does not match ${PQ_SEED_ENV}` +
      (allowPrev ? ` nor ${PQ_SEED_PREV_ENV}` : ''),
  );
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Formato que escribe `encryptSecret` con el entorno actual. */
export function vaultWriteFormat(): VaultFormat {
  return loadSeed(PQ_SEED_ENV) ? 'v2' : 'v1';
}

/**
 * Cifra `plaintext`: v2 si hay `UTOPIA_VAULT_PQ_SEED`, v1 si no.
 *
 * `context` (ver `vault-context.ts`) debe ser idéntico al descifrar. v1 no
 * puede autenticarlo y lo ignora.
 */
export function encryptSecret(plaintext: string, context?: VaultContext): string {
  const key = loadKey(KEY_ENV, true)!;
  const seed = loadSeed(PQ_SEED_ENV);
  if (!seed) return sealV1(key, plaintext);
  if (seed.equals(key)) {
    // Con el mismo valor bastaría una sola fuga: v2 perdería su razón de ser.
    throw new Error(`[vault] ${PQ_SEED_ENV} must differ from ${KEY_ENV}`);
  }
  return sealV2(plaintext, deriveKeyPair(seed), key, context);
}

/**
 * Descifra SÓLO con las claves vigentes. Para leer datos guardados use
 * `tryDecryptWithRotation`, que también acepta las anteriores.
 */
export function decryptSecret(envelope: string, context?: VaultContext): string {
  const key = loadKey(KEY_ENV, true)!;
  if (detectFormat(envelope) === 'v1') return openV1(key, envelope);
  const parsed = parseV2(envelope);
  const { seed } = seedForKid(parsed.kid, false);
  return openV2(parsed, seed, [key], context).plaintext;
}

/**
 * Descifra aceptando claves en rotación. La semilla se elige por `kid`; la
 * clave simétrica no está identificada en el sobre, así que se intenta
 * `UTOPIA_VAULT_KEY` y, si el tag no valida, `UTOPIA_VAULT_KEY_PREV`.
 *
 * Si ninguna sirve, lanza el último error.
 */
export function tryDecryptWithRotation(
  envelope: string,
  context?: VaultContext,
): DecryptedSecret {
  const currentKey = loadKey(KEY_ENV, true)!;

  if (detectFormat(envelope) === 'v2') {
    const parsed = parseV2(envelope);
    const { seed, keyVersion } = seedForKid(parsed.kid, true);
    const prevKey = loadKey(KEY_PREV_ENV, false);
    const keys = prevKey ? [currentKey, prevKey] : [currentKey];
    const { plaintext, keyIndex } = openV2(parsed, seed, keys, context);
    return {
      plaintext,
      keyVersion: keyIndex === 0 ? keyVersion : 'prev',
      format: 'v2',
    };
  }

  try {
    return { plaintext: openV1(currentKey, envelope), keyVersion: 'current', format: 'v1' };
  } catch (currentErr) {
    const prevKey = loadKey(KEY_PREV_ENV, false);
    if (!prevKey) {
      throw currentErr;
    }
    return { plaintext: openV1(prevKey, envelope), keyVersion: 'prev', format: 'v1' };
  }
}

/**
 * `true` si `value` tiene la forma de un sobre del vault (v1 o v2). Evita
 * cifrar dos veces; no decodifica ni valida el contenido.
 */
export function isEncryptedEnvelope(value: string): boolean {
  const segments = value.split(':').length;
  return (
    (value.startsWith(`${V1_VERSION}:${V1_ALGO}:`) && segments === V1_SEGMENTS) ||
    (value.startsWith(`${V2_VERSION}:${V2_ALGO}:`) && segments === V2_SEGMENTS)
  );
}
