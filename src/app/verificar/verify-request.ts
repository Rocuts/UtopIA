// Traduce lo que la persona pega (código, id y huella, o el JSON de
// verificación) al cuerpo de POST /api/verificar. Módulo puro.

export type VerifyRequest =
  | { code: string }
  | { reportId: string; reportHash: string }
  | Record<string, unknown>;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const HEX64 = /(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/i;
// El código puede llegar con su rótulo delante y partido en dos líneas por el PDF.
const CODE = /(?<![0-9A-Z-])[0-9A-Z]{5}(?:-[0-9A-Z]{5}){7}(?![0-9A-Z-])/i;
const BARE_CODE = /^[0-9A-Z]{40}$/i;

/** Cuerpo de la consulta, o null si el texto no trae nada reconocible. */
export function buildVerifyRequest(text: string): VerifyRequest | null {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      return parsed.declaration && parsed.signature ? parsed : null;
    } catch {
      return null;
    }
  }
  const reportId = trimmed.match(UUID)?.[0].toLowerCase();
  const reportHash = trimmed.match(HEX64)?.[0].toLowerCase();
  if (reportId && reportHash) return { reportId, reportHash };
  const compact = trimmed.replace(/\s+/g, '');
  const code = compact.match(CODE)?.[0] ?? compact.match(BARE_CODE)?.[0];
  return code ? { code: code.toUpperCase() } : null;
}
