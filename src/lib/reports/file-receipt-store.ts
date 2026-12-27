import 'server-only';
import { hayBase } from '@/lib/config/modo-sin-base';
import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';

import { getDb } from '@/lib/db/client';
import { reports } from '@/lib/db/schema';
import { getActiveSigner, getPublishedKeys } from '@/lib/security/pqc/hybrid-signature';
import { FINANCIAL_REPORT_CONTRACT_VERSION } from './financial-report-version';
import {
  FILE_RECEIPT_FORMAT,
  SHA256_HEX,
  checkSignedFileReceipt,
  fileReceiptId,
  parseSignedFileReceipt,
  signFileReceipt,
  type FileReceipt,
  type SignedFileReceipt,
} from './file-receipt';

// ---------------------------------------------------------------------------
// Almacenamiento de los recibos de emisión en la tabla `reports`
// ---------------------------------------------------------------------------
// Una fila (kind propio, workspace del informe) por huella de archivo, con id
// derivado de la huella: la consulta pública es una lectura por clave primaria.
//
// La misma huella emitida dos veces: gana el primer recibo, que ya dice lo
// mismo salvo la fecha. La huella la calcula el servidor sobre los bytes que
// acaba de producir —nunca llega en la petición— y esos bytes llevan impreso el
// id de una versión del propio workspace, así que nadie puede reservar la de
// otro. Aun así, un choque con una fila de otro workspace o de otro informe no
// se da por bueno ni se sobrescribe: el archivo queda sin registrar.
// ---------------------------------------------------------------------------

export const FINANCIAL_FILE_RECEIPT_KIND = 'financial_file_receipt';

/** El recibo no puede retener la descarga más que esto. */
const REGISTER_TIMEOUT_MS = 5_000;

export type FileReceiptOutcome = 'registered' | 'unavailable';

export interface IssuedFile {
  workspaceId: string | null;
  reportId: string;
  reportHash: string;
  fileFormat: FileReceipt['fileFormat'];
  bytes: Uint8Array;
  /** El archivo, o la versión firmada de la que sale, está marcado BORRADOR. */
  draft: boolean;
}

/**
 * Firma y guarda el recibo del archivo que se va a entregar. Devuelve null sin
 * clave de firma. No lanza ni se queda esperando: si no se pudo confirmar que
 * quedó guardado responde `unavailable` y el archivo no se declara verificable.
 */
export async function registerIssuedFile(file: IssuedFile): Promise<FileReceiptOutcome | null> {
  if (!getActiveSigner()) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), REGISTER_TIMEOUT_MS);
  });
  try {
    const outcome = await Promise.race([store(file), timeout]);
    if (outcome === true) return 'registered';
    console.error(`[reports/file-receipt-store] recibo sin registrar: ${outcome || 'conflicto'}`);
  } catch (err) {
    // El mensaje del driver puede llevar los parámetros de la consulta.
    console.error('[reports/file-receipt-store] recibo sin registrar:', err instanceof Error ? err.name : 'unknown');
  } finally {
    clearTimeout(timer);
  }
  return 'unavailable';
}

async function store(file: IssuedFile): Promise<boolean> {
  const signer = getActiveSigner();
  if (!signer || !hayBase() || !file.workspaceId) return false;
  const fileSha256 = createHash('sha256').update(file.bytes).digest('hex');
  const signed = signFileReceipt(
    {
      format: FILE_RECEIPT_FORMAT,
      reportId: file.reportId.toLowerCase(),
      reportHash: file.reportHash,
      contractVersion: FINANCIAL_REPORT_CONTRACT_VERSION,
      fileFormat: file.fileFormat,
      fileSize: file.bytes.byteLength,
      fileSha256,
      issuedAt: new Date().toISOString(),
      status: file.draft ? 'borrador' : 'sellado',
    },
    signer,
  );
  const id = fileReceiptId(fileSha256);
  const inserted = await getDb()
    .insert(reports)
    .values({
      id,
      workspaceId: file.workspaceId,
      kind: FINANCIAL_FILE_RECEIPT_KIND,
      title: `Recibo de emisión ${file.fileFormat}`,
      data: signed as unknown as Record<string, unknown>,
    })
    .onConflictDoNothing()
    .returning({ id: reports.id });
  if (inserted.length > 0) return true;

  const [row] = await getDb()
    .select({ data: reports.data })
    .from(reports)
    .where(
      and(
        eq(reports.id, id),
        eq(reports.workspaceId, file.workspaceId),
        eq(reports.kind, FINANCIAL_FILE_RECEIPT_KIND),
      ),
    )
    .limit(1);
  const existing = readReceipt(row?.data, fileSha256);
  return existing.state === 'valid' && existing.signed.declaration.reportId === signed.declaration.reportId;
}

export type StoredReceipt =
  | { state: 'invalid' }
  | { state: 'unknown_key' }
  | { state: 'valid'; signed: SignedFileReceipt; keyStatus: 'active' | 'retired' };

/** Exige las dos firmas y que el recibo sea el de ESA huella. */
function readReceipt(raw: unknown, fileSha256: string): StoredReceipt {
  const signed = parseSignedFileReceipt(raw);
  if (!signed || signed.declaration.fileSha256 !== fileSha256) return { state: 'invalid' };
  const check = checkSignedFileReceipt(signed, getPublishedKeys());
  if (check.result !== 'valid') return { state: check.result };
  return { state: 'valid', signed, keyStatus: check.key.status ?? 'active' };
}

export type PublicReceiptLookup =
  | { ok: true; stored: StoredReceipt }
  | { ok: false; reason: 'not_found' | 'unavailable' };

/**
 * Consulta pública por huella, sin workspace de sesión: la hace un tercero que
 * tiene el archivo. Lee una fila por clave primaria; el recibo no lleva nombre,
 * NIT ni cifras, y el workspace no sale de la base.
 */
export async function lookupFileReceipt(fileSha256: string): Promise<PublicReceiptLookup> {
  if (!hayBase()) return { ok: false, reason: 'unavailable' };
  if (!SHA256_HEX.test(fileSha256)) return { ok: false, reason: 'not_found' };
  try {
    const [row] = await getDb()
      .select({ data: reports.data })
      .from(reports)
      .where(and(eq(reports.id, fileReceiptId(fileSha256)), eq(reports.kind, FINANCIAL_FILE_RECEIPT_KIND)))
      .limit(1);
    return row ? { ok: true, stored: readReceipt(row.data, fileSha256) } : { ok: false, reason: 'not_found' };
  } catch (err) {
    console.error('[reports/file-receipt-store] lectura fallida:', err instanceof Error ? err.name : 'unknown');
    return { ok: false, reason: 'unavailable' };
  }
}
