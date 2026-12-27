import { z } from 'zod';
import {
  HYBRID_SIGNATURE_ALG,
  verifyHybrid,
  type HybridKeyPair,
  type HybridPublicKey,
  type HybridSignature,
  type PublishedKey,
} from '@/lib/security/pqc/hybrid-signature';
import { canonicalJson } from './canonical';

// ---------------------------------------------------------------------------
// Declaración de integridad firmada de una versión del informe
// ---------------------------------------------------------------------------
// Lo que la plataforma firma no es el informe sino una declaración corta que lo
// identifica: "emití la versión `reportId`, cuya huella es `reportHash`, de
// este periodo, en esta fecha y en este estado". No lleva nombre, NIT ni
// cifras: puede publicarse y conservarse sin revelar datos del cliente.
//
// Formato, verificación independiente y límites: docs/security/FIRMA_INFORMES.md.
// Módulo puro (sin DB ni sesión): lo comparten la persistencia, la ruta pública
// y `scripts/verify-report-signature.ts`.
// ---------------------------------------------------------------------------

export const REPORT_DECLARATION_FORMAT = 'utopia.firma-informe.v1';

/** Contexto de la firma híbrida: fijo por formato de declaración. */
export const REPORT_SIGNATURE_CONTEXT = 'utopia.firma-informe.v1';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX64 = /^[0-9a-f]{64}$/;

// Estrictos: un campo añadido al JSON no lo cubriría la firma y podría leerse
// como parte de lo firmado.
const declarationSchema = z.strictObject({
  format: z.literal(REPORT_DECLARATION_FORMAT),
  reportId: z.string().regex(UUID),
  reportHash: z.string().regex(HEX64),
  contractVersion: z.string().min(1).max(80),
  /** Periodo(s) del informe; null si no se pudo leer una fecha del encabezado. */
  period: z.string().max(60).nullable(),
  /** ISO 8601 (UTC), reloj del servidor. No es un estampado cronológico. */
  issuedAt: z.iso.datetime(),
  status: z.enum(['sellado', 'borrador']),
});

export const declarationSignatureSchema = z.strictObject({
  alg: z.literal(HYBRID_SIGNATURE_ALG),
  kid: z.string().regex(/^[0-9a-f]{32}$/),
  ed25519: z.string().max(100),
  mlDsa65: z.string().max(5_000),
});

const signedDeclarationSchema = z.strictObject({
  declaration: declarationSchema,
  signature: declarationSignatureSchema,
});

export type ReportDeclaration = z.infer<typeof declarationSchema>;
export type SignedReportDeclaration = z.infer<typeof signedDeclarationSchema>;

export interface Signed<D> {
  declaration: D;
  signature: HybridSignature;
}

/** Bytes que se firman: JSON canónico de algoritmo, clave y declaración. */
function signedMessage(declaration: unknown, kid: string): Uint8Array {
  const text = canonicalJson({ alg: HYBRID_SIGNATURE_ALG, declaration, kid });
  return new Uint8Array(Buffer.from(text, 'utf8'));
}

/** Firma una declaración (de versión o de archivo) en su propio contexto. */
export function signInContext<D>(declaration: D, context: string, signer: HybridKeyPair): Signed<D> {
  return {
    declaration,
    signature: signer.sign(signedMessage(declaration, signer.publicKey.kid), context),
  };
}

type TrustedKey = HybridPublicKey & Partial<Pick<PublishedKey, 'status'>>;

export type DeclarationCheck =
  | { result: 'valid'; key: TrustedKey }
  | { result: 'invalid' }
  | { result: 'unknown_key' };

/** Verifica una declaración, en su contexto, contra claves públicas de confianza. */
export function checkInContext(
  signed: Signed<unknown>,
  context: string,
  keys: readonly TrustedKey[],
): DeclarationCheck {
  const key = keys.find((k) => k.kid === signed.signature.kid);
  if (!key) return { result: 'unknown_key' };
  const ok = verifyHybrid(signed.signature, signedMessage(signed.declaration, key.kid), context, key);
  return ok ? { result: 'valid', key } : { result: 'invalid' };
}

export function signDeclaration(declaration: ReportDeclaration, signer: HybridKeyPair): SignedReportDeclaration {
  return signInContext(declaration, REPORT_SIGNATURE_CONTEXT, signer);
}

/** Declaración firmada con forma válida, o null. No comprueba las firmas. */
export function parseSignedDeclaration(value: unknown): SignedReportDeclaration | null {
  const parsed = signedDeclarationSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function checkSignedDeclaration(
  signed: SignedReportDeclaration,
  keys: readonly TrustedKey[],
): DeclarationCheck {
  return checkInContext(signed, REPORT_SIGNATURE_CONTEXT, keys);
}

// ---------------------------------------------------------------------------
// Periodo publicable
// ---------------------------------------------------------------------------

const PERIOD_TOKEN =
  /(?<!\w)(?:(?:[TQ][1-4]|[SH][12])[ -]?)?(?:19|20)\d{2}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?(?!\w)/gi;

/**
 * Periodo que entra en la declaración. El encabezado del informe es texto libre
 * del usuario: sólo salen de él las fechas reconocibles (2025, 2025-12, T4
 * 2025…), para que la declaración pública no arrastre un nombre o un NIT.
 */
export function publishablePeriod(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const tokens = [...new Set(text.match(PERIOD_TOKEN) ?? [])].slice(0, 4);
  return tokens.length > 0 ? tokens.join(' / ') : null;
}

// ---------------------------------------------------------------------------
// Código de verificación impreso
// ---------------------------------------------------------------------------
// 40 caracteres base32 (Crockford): el UUID de la versión (16 bytes) y los
// primeros 9 bytes de su huella. Localiza la versión sin transcribir id y
// huella completos (100 caracteres); los 122 bits aleatorios del UUID más 72
// de la huella impiden enumerar informes probando códigos.

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_BYTES = 25;
const CODE_CHARS = 40;
const HASH_PREFIX_HEX = 18;

export function verificationCode(reportId: string, reportHash: string): string {
  let bits = BigInt(`0x${reportId.replace(/-/g, '')}${reportHash.slice(0, HASH_PREFIX_HEX)}`);
  let out = '';
  for (let i = 0; i < CODE_CHARS; i++) {
    out = CROCKFORD[Number(bits & BigInt(31))] + out;
    bits >>= BigInt(5);
  }
  return out.match(/.{5}/g)!.join('-');
}

/** Id y prefijo de huella de un código; tolera espacios, minúsculas y O/I/L. */
export function decodeVerificationCode(text: string): { reportId: string; hashPrefix: string } | null {
  if (text.length > 200) return null;
  const clean = text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (clean.length !== CODE_CHARS) return null;
  let bits = BigInt(0);
  for (const ch of clean) {
    const v = CROCKFORD.indexOf(ch);
    if (v < 0) return null;
    bits = (bits << BigInt(5)) | BigInt(v);
  }
  const hex = bits.toString(16).padStart(CODE_BYTES * 2, '0');
  const reportId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  return { reportId, hashPrefix: hex.slice(32) };
}
