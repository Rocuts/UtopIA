import { financialExportBlockers } from '@/lib/export/financial-export-validation';
import { getActiveSigner, getPublishedKeys, HYBRID_SIGNATURE_ALG } from '@/lib/security/pqc/hybrid-signature';
import { verifyFinancialReportVersion, type FinancialReportVersionData } from './financial-report-version';
import { isProvisionalDraft } from './provenance-stamp';
import type { ReportSignatureSummary } from './report-ref';
import {
  REPORT_DECLARATION_FORMAT,
  checkSignedDeclaration,
  parseSignedDeclaration,
  publishablePeriod,
  signDeclaration,
  verificationCode,
  type SignedReportDeclaration,
} from './signed-declaration';

// ---------------------------------------------------------------------------
// Firma de las versiones persistidas
// ---------------------------------------------------------------------------
// La declaración firmada se guarda en `reports.data.signature`, FUERA del sobre
// que cubre `reportHash`: la huella de la versión no cambia y las versiones sin
// firma (todas las anteriores) se leen igual.
// ---------------------------------------------------------------------------

/**
 * Firma la versión con la clave activa; null si no hay semilla configurada.
 * No firma una versión que no reproduzca su propia huella. El estado sale de
 * las mismas reglas que /export: con el override BORRADOR o con cualquier
 * bloqueante de exportación la declaración dice `borrador`.
 */
export function signReportVersion(
  reportId: string,
  version: FinancialReportVersionData,
): SignedReportDeclaration | null {
  const signer = getActiveSigner();
  if (!signer) return null;
  const verified = verifyFinancialReportVersion(version);
  if (!verified.ok) throw new Error(`versión no firmable: ${verified.reason}`);
  const { report, preprocessed } = verified;
  const draft = isProvisionalDraft(report) || financialExportBlockers(report, preprocessed).length > 0;
  return signDeclaration(
    {
      format: REPORT_DECLARATION_FORMAT,
      reportId: reportId.toLowerCase(),
      reportHash: version.reportHash,
      contractVersion: version.contractVersion,
      period: publishablePeriod(report.company?.fiscalPeriod),
      issuedAt: version.createdAt,
      status: draft ? 'borrador' : 'sellado',
    },
    signer,
  );
}

export type StoredSignature =
  | { state: 'unsigned' }
  | { state: 'invalid' }
  | { state: 'unknown_key'; signed: SignedReportDeclaration }
  | { state: 'valid'; signed: SignedReportDeclaration; keyStatus: 'active' | 'retired' };

/**
 * Estado de la firma guardada junto a una versión. Además de las dos firmas
 * exige que la declaración sea la de ESA fila: una declaración auténtica de
 * otra versión, copiada aquí, es `invalid`.
 */
export function readStoredSignature(
  row: { reportId: string; reportHash: string },
  raw: unknown,
): StoredSignature {
  if (raw === undefined || raw === null) return { state: 'unsigned' };
  const signed = parseSignedDeclaration(raw);
  if (!signed) return { state: 'invalid' };
  const d = signed.declaration;
  if (d.reportId !== row.reportId.toLowerCase() || d.reportHash !== row.reportHash) return { state: 'invalid' };
  const check = checkSignedDeclaration(signed, getPublishedKeys());
  if (check.result === 'valid') return { state: 'valid', signed, keyStatus: check.key.status ?? 'active' };
  return check.result === 'unknown_key' ? { state: 'unknown_key', signed } : { state: 'invalid' };
}

const SITE_URL = 'https://utopia-ai.co';

/** URL pública de verificación que se imprime en los documentos. */
export function verificationUrl(): string {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const base = process.env.NEXT_PUBLIC_APP_URL?.trim() || (vercel ? `https://${vercel}` : SITE_URL);
  return `${base.replace(/\/+$/, '')}/verificar`;
}

/** Resumen imprimible de la firma; undefined si la versión no está firmada. */
export function signatureSummary(stored: StoredSignature): ReportSignatureSummary | undefined {
  if (stored.state !== 'valid' && stored.state !== 'unknown_key') return undefined;
  const { declaration, signature } = stored.signed;
  return {
    state: stored.state,
    alg: HYBRID_SIGNATURE_ALG,
    kid: signature.kid,
    code: verificationCode(declaration.reportId, declaration.reportHash),
    status: declaration.status,
    verifyUrl: verificationUrl(),
  };
}
