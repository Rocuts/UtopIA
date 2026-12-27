import { createHash, hkdfSync, randomBytes } from 'node:crypto';
import { ed25519 } from '@noble/curves/ed25519.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

// ---------------------------------------------------------------------------
// Firma híbrida Ed25519 + ML-DSA-65 (FIPS 204)
// ---------------------------------------------------------------------------
// Dos firmas independientes sobre los MISMOS bytes; la verificación exige las
// DOS. Mientras una de las dos primitivas resista, la firma no se falsifica:
// Ed25519 cubre un eventual defecto de ML-DSA (algoritmo e implementación más
// jóvenes) y ML-DSA cubre a Ed25519 frente a un computador cuántico.
//
// Separación de dominio. Lo que firman ambas primitivas es
//
//   M' = "utopia.hybrid-sig.ed25519+ml-dsa-65.v1" ‖ 0x00
//        ‖ len(contexto) (1 byte) ‖ contexto ‖ mensaje
//
// de modo que una de las dos firmas, separada de la otra, no sirve como firma
// "sólo Ed25519" o "sólo ML-DSA" de ningún otro protocolo, y una firma emitida
// para un contexto no vale en otro. ML-DSA recibe además el contexto en su
// parámetro `ctx` nativo (FIPS 204 §5.2).
//
// Claves. Una semilla de 32 bytes (`UTOPIA_SIGNING_SEED`, base64) de la que
// salen, por HKDF-SHA-256 con etiquetas distintas, las semillas de cada
// primitiva. El `kid` es la huella de las dos claves públicas juntas: cambiar
// cualquiera de ellas cambia el identificador.
//
// Las primitivas son de `@noble/curves` y `@noble/post-quantum`; aquí sólo hay
// composición. Los mensajes de error nunca incluyen material de clave.
// ---------------------------------------------------------------------------

export const HYBRID_SIGNATURE_ALG = 'Ed25519+ML-DSA-65';

export const SIGNING_SEED_ENV = 'UTOPIA_SIGNING_SEED';
export const SIGNING_PUBLIC_KEYS_PREV_ENV = 'UTOPIA_SIGNING_PUBLIC_KEYS_PREV';

const DOMAIN = 'utopia.hybrid-sig.ed25519+ml-dsa-65.v1';
const KID_DOMAIN = 'utopia.hybrid-sig.kid.v1';
const HKDF_SALT = 'utopia.signing-seed.v1';
const HKDF_INFO_ED25519 = 'utopia.signing-seed.v1/ed25519';
const HKDF_INFO_ML_DSA_65 = 'utopia.signing-seed.v1/ml-dsa-65';

const SEED_BYTES = 32;
const ED25519_PUBLIC_BYTES = 32;
const ED25519_SIGNATURE_BYTES = 64;
/** FIPS 204, tabla 2: ML-DSA-65. */
const ML_DSA_65_PUBLIC_BYTES = 1952;
const ML_DSA_65_SIGNATURE_BYTES = 3309;

export interface HybridPublicKey {
  /** 32 caracteres hexadecimales (128 bits) de la huella de ambas claves. */
  kid: string;
  ed25519: Uint8Array;
  mlDsa65: Uint8Array;
}

export interface HybridKeyPair {
  publicKey: HybridPublicKey;
  /** Firma `message` en `context`. La clave privada no sale del cierre. */
  sign(message: Uint8Array, context: string): HybridSignature;
}

/** Las dos firmas, en base64url sin relleno. */
export interface HybridSignature {
  alg: typeof HYBRID_SIGNATURE_ALG;
  kid: string;
  ed25519: string;
  mlDsa65: string;
}

const utf8 = (s: string): Uint8Array => new Uint8Array(Buffer.from(s, 'utf8'));

function framed(message: Uint8Array, context: string): Uint8Array {
  const ctx = utf8(context);
  if (ctx.length === 0 || ctx.length > 255) {
    throw new Error('[hybrid-signature] el contexto debe tener entre 1 y 255 bytes');
  }
  return new Uint8Array(Buffer.concat([utf8(DOMAIN), Uint8Array.of(0, ctx.length), ctx, message]));
}

export function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

/**
 * Decodifica base64url sin relleno en su forma canónica y con longitud exacta;
 * null en otro caso. `Buffer.from` ignora caracteres ajenos al alfabeto: sin
 * esta comprobación dos textos distintos representarían la misma firma.
 */
function fromBase64Url(text: unknown, length: number): Uint8Array | null {
  if (typeof text !== 'string') return null;
  const bytes = Buffer.from(text, 'base64url');
  if (bytes.length !== length || bytes.toString('base64url') !== text) return null;
  return new Uint8Array(bytes);
}

/** Identificador de clave: huella SHA-256 truncada de las dos claves públicas. */
export function computeKid(ed25519Public: Uint8Array, mlDsa65Public: Uint8Array): string {
  return createHash('sha256')
    .update(KID_DOMAIN)
    .update(Uint8Array.of(0))
    .update(ed25519Public)
    .update(mlDsa65Public)
    .digest('hex')
    .slice(0, 32);
}

// ---------------------------------------------------------------------------
// Semilla y claves
// ---------------------------------------------------------------------------

/** Semilla nueva para `UTOPIA_SIGNING_SEED` (32 bytes aleatorios, base64). */
export function generateSigningSeed(): string {
  return randomBytes(SEED_BYTES).toString('base64');
}

function decodeSeed(seedBase64: string): Buffer {
  const text = seedBase64.trim();
  const bytes = Buffer.from(text, 'base64');
  const unpadded = text.replace(/=+$/, '');
  if (bytes.length !== SEED_BYTES || bytes.toString('base64').replace(/=+$/, '') !== unpadded) {
    throw new Error(`[hybrid-signature] ${SIGNING_SEED_ENV} debe ser base64 de exactamente 32 bytes`);
  }
  if (bytes.every((b) => b === bytes[0])) {
    throw new Error(`[hybrid-signature] ${SIGNING_SEED_ENV} no es una semilla aleatoria`);
  }
  return bytes;
}

function subSeed(seed: Buffer, info: string): Uint8Array {
  return new Uint8Array(hkdfSync('sha256', seed, HKDF_SALT, info, SEED_BYTES));
}

/** Par de claves híbrido derivado de la semilla (determinista). */
export function keyPairFromSeed(seedBase64: string): HybridKeyPair {
  const seed = decodeSeed(seedBase64);
  const edSecret = subSeed(seed, HKDF_INFO_ED25519);
  const mlDsa = ml_dsa65.keygen(subSeed(seed, HKDF_INFO_ML_DSA_65));
  const edPublic = ed25519.getPublicKey(edSecret);
  const kid = computeKid(edPublic, mlDsa.publicKey);
  return {
    publicKey: { kid, ed25519: edPublic, mlDsa65: mlDsa.publicKey },
    sign(message, context) {
      const m = framed(message, context);
      return {
        alg: HYBRID_SIGNATURE_ALG,
        kid,
        ed25519: toBase64Url(ed25519.sign(m, edSecret)),
        mlDsa65: toBase64Url(ml_dsa65.sign(m, mlDsa.secretKey, { context: utf8(context) })),
      };
    },
  };
}

/**
 * Clave pública en una línea, `<ed25519>.<mlDsa65>` en base64url: el formato de
 * cada entrada de `UTOPIA_SIGNING_PUBLIC_KEYS_PREV`.
 */
export function encodePublicKey(key: HybridPublicKey): string {
  return `${toBase64Url(key.ed25519)}.${toBase64Url(key.mlDsa65)}`;
}

/** Lee una clave pública `<ed25519>.<mlDsa65>`; null si no tiene esa forma. */
export function decodePublicKey(text: string): HybridPublicKey | null {
  const parts = text.split('.');
  if (parts.length !== 2) return null;
  const ed = fromBase64Url(parts[0], ED25519_PUBLIC_BYTES);
  const ml = fromBase64Url(parts[1], ML_DSA_65_PUBLIC_BYTES);
  if (!ed || !ml) return null;
  return { kid: computeKid(ed, ml), ed25519: ed, mlDsa65: ml };
}

// ---------------------------------------------------------------------------
// Verificación
// ---------------------------------------------------------------------------

/**
 * `true` sólo si las DOS firmas son válidas para `message` en `context` con las
 * dos claves de `key`. Una firma ausente, de otra longitud, no canónica, con
 * otro algoritmo o con otro `kid` no verifica: no hay modo degradado.
 */
export function verifyHybrid(
  signature: HybridSignature,
  message: Uint8Array,
  context: string,
  key: HybridPublicKey,
): boolean {
  if (signature.alg !== HYBRID_SIGNATURE_ALG || signature.kid !== key.kid) return false;
  if (computeKid(key.ed25519, key.mlDsa65) !== key.kid) return false;
  const edSignature = fromBase64Url(signature.ed25519, ED25519_SIGNATURE_BYTES);
  const mlSignature = fromBase64Url(signature.mlDsa65, ML_DSA_65_SIGNATURE_BYTES);
  if (!edSignature || !mlSignature) return false;
  const m = framed(message, context);
  try {
    // `zip215: false`: verificación estricta de RFC 8032 (rechaza puntos no
    // canónicos y de orden pequeño), la que aplican los verificadores externos.
    const edOk = ed25519.verify(edSignature, m, key.ed25519, { zip215: false });
    const mlOk = ml_dsa65.verify(mlSignature, m, key.mlDsa65, { context: utf8(context) });
    return edOk && mlOk;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Llavero del entorno
// ---------------------------------------------------------------------------

export interface PublishedKey extends HybridPublicKey {
  status: 'active' | 'retired';
}

// Derivar ML-DSA cuesta unos milisegundos: se conserva el último par derivado
// del mismo valor de la variable (las pruebas la cambian entre casos).
let cachedSigner: { raw: string; pair: HybridKeyPair | null } | null = null;

/**
 * Firmante activo del entorno, o null si no hay semilla. Una semilla mal
 * formada tampoco firma: se avisa en el log (sin su valor) y el informe sale
 * declarado "sin firma", nunca con una firma simulada.
 */
export function getActiveSigner(): HybridKeyPair | null {
  const raw = process.env[SIGNING_SEED_ENV] ?? '';
  if (raw.trim() === '') return null;
  if (cachedSigner?.raw === raw) return cachedSigner.pair;
  let pair: HybridKeyPair | null = null;
  try {
    pair = keyPairFromSeed(raw);
  } catch (err) {
    console.error(err instanceof Error ? err.message : '[hybrid-signature] semilla inválida');
  }
  cachedSigner = { raw, pair };
  return pair;
}

let cachedRetired: { raw: string; keys: HybridPublicKey[] } | null = null;

function getRetiredKeys(): HybridPublicKey[] {
  const raw = process.env[SIGNING_PUBLIC_KEYS_PREV_ENV] ?? '';
  if (cachedRetired?.raw === raw) return cachedRetired.keys;
  const keys: HybridPublicKey[] = [];
  raw
    .split(/[\s,]+/)
    .filter(Boolean)
    .forEach((entry, i) => {
      const key = decodePublicKey(entry);
      if (key) keys.push(key);
      else console.error(`[hybrid-signature] ${SIGNING_PUBLIC_KEYS_PREV_ENV}: la entrada ${i + 1} no es una clave pública válida`);
    });
  cachedRetired = { raw, keys };
  return keys;
}

/** Claves con las que hoy se verifica: la activa (si hay semilla) y las retiradas. */
export function getPublishedKeys(): PublishedKey[] {
  const active = getActiveSigner()?.publicKey;
  const out: PublishedKey[] = active ? [{ ...active, status: 'active' }] : [];
  for (const key of getRetiredKeys()) {
    if (!out.some((k) => k.kid === key.kid)) out.push({ ...key, status: 'retired' });
  }
  return out;
}
