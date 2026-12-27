import { z } from 'zod';
import type { HybridKeyPair } from '@/lib/security/pqc/hybrid-signature';
import { canonicalHash } from './canonical';
import {
  checkInContext,
  declarationSignatureSchema,
  signInContext,
  type DeclarationCheck,
} from './signed-declaration';

// ---------------------------------------------------------------------------
// Recibo de emisión de un archivo (PDF o Excel)
// ---------------------------------------------------------------------------
// La declaración de versión no dice nada del archivo que recibe un tercero:
// alguien puede editar las cifras y dejar intacto el código. El recibo firma la
// huella SHA-256 de los BYTES que entregó /export, así que cualquier cambio
// —también volver a guardar el archivo— deja de coincidir. Cubre todo lo que el
// archivo contiene, incluidas las Partes IV y V.
//
// No puede ir impreso en el archivo (cambiaría su huella): se guarda en la
// plataforma y se busca por la huella (file-receipt-store.ts).
// Módulo puro: lo comparten la exportación, la ruta pública y el script.
// ---------------------------------------------------------------------------

export const FILE_RECEIPT_FORMAT = 'utopia.recibo-archivo.v1';

/** Contexto propio: una firma de versión no vale como recibo ni al revés. */
export const FILE_RECEIPT_CONTEXT = 'utopia.recibo-archivo.v1';

export const SHA256_HEX = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const fileReceiptSchema = z.strictObject({
  format: z.literal(FILE_RECEIPT_FORMAT),
  reportId: z.string().regex(UUID),
  reportHash: z.string().regex(SHA256_HEX),
  /** Contrato de reglas con que se produjo ESTE archivo. */
  contractVersion: z.string().min(1).max(80),
  fileFormat: z.enum(['pdf', 'xlsx']),
  fileSize: z.number().int().positive(),
  fileSha256: z.string().regex(SHA256_HEX),
  /** ISO 8601 (UTC), reloj del servidor. */
  issuedAt: z.iso.datetime(),
  /** `borrador` si el archivo salió marcado como tal, por el motivo que sea. */
  status: z.enum(['sellado', 'borrador']),
});

const signedFileReceiptSchema = z.strictObject({
  declaration: fileReceiptSchema,
  signature: declarationSignatureSchema,
});

export type FileReceipt = z.infer<typeof fileReceiptSchema>;
export type SignedFileReceipt = z.infer<typeof signedFileReceiptSchema>;

export function signFileReceipt(receipt: FileReceipt, signer: HybridKeyPair): SignedFileReceipt {
  return signInContext(receipt, FILE_RECEIPT_CONTEXT, signer);
}

/** Recibo firmado con forma válida, o null. No comprueba las firmas. */
export function parseSignedFileReceipt(value: unknown): SignedFileReceipt | null {
  const parsed = signedFileReceiptSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function checkSignedFileReceipt(
  signed: SignedFileReceipt,
  keys: Parameters<typeof checkInContext>[2],
): DeclarationCheck {
  return checkInContext(signed, FILE_RECEIPT_CONTEXT, keys);
}

/**
 * Id de la fila que guarda el recibo: UUID v8 (RFC 9562) derivado sólo de la
 * huella. La consulta pública conoce la huella y nada más, así que con él busca
 * por clave primaria en vez de recorrer la tabla.
 */
export function fileReceiptId(fileSha256: string): string {
  const h = canonicalHash({ scope: FILE_RECEIPT_FORMAT, fileSha256 });
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
