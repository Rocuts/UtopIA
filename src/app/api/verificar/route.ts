import { NextResponse } from 'next/server';
import { checkRateLimitDynamic } from '@/lib/security/rate-limit';
import { getPublishedKeys } from '@/lib/security/pqc/hybrid-signature';
import { parseReportRef } from '@/lib/reports/report-ref';
import { SHA256_HEX, checkSignedFileReceipt, parseSignedFileReceipt, type SignedFileReceipt } from '@/lib/reports/file-receipt';
import { lookupFileReceipt } from '@/lib/reports/file-receipt-store';
import { lookupReportSignature } from '@/lib/reports/report-signature-lookup';
import {
  checkSignedDeclaration,
  decodeVerificationCode,
  parseSignedDeclaration,
  type DeclarationCheck,
  type SignedReportDeclaration,
} from '@/lib/reports/signed-declaration';

// ---------------------------------------------------------------------------
// POST /api/verificar — verificación pública de la firma de un informe
// ---------------------------------------------------------------------------
// Sin sesión: la usa quien recibió el documento. Acepta UNA de estas entradas:
//   { code }                     código impreso en el PDF o el Excel
//   { reportId, reportHash }     identificador y huella impresos
//   { fileSha256 }               huella del PDF o Excel recibido; el archivo se
//                                queda en el navegador del tercero
//   { declaration, signature }   el JSON de verificación, de una versión o de un
//                                archivo (no consulta la base)
//
// Respuesta: { result } con
//   valid        las dos firmas verifican; incluye el JSON de verificación,
//                que no lleva nombre, NIT ni cifras. Sólo por `fileSha256`
//                dice algo del archivo: es idéntico al emitido
//   invalid      no corresponde a ninguna versión ni archivo registrado, o la firma no
//                verifica (deliberadamente sin distinguir: un id existente con
//                otra huella responde igual que uno inexistente)
//   unsigned     la versión existe y nunca se firmó
//   unknown_key  firmada con una clave que la plataforma no publica
// ---------------------------------------------------------------------------

export const runtime = 'nodejs';
export const maxDuration = 15;

const REQUESTS_PER_MINUTE = 20;
/** Una declaración firmada ocupa unos 5 KB. */
const MAX_BODY_CHARS = 16_384;

const HEADERS = { 'Cache-Control': 'no-store' };

/** Misma precedencia que `src/proxy.ts`: la IP que pone el borde, no la que envía el cliente. */
function edgeIp(req: Request): string {
  return (
    req.headers.get('x-real-ip') ||
    req.headers.get('x-forwarded-for')?.split(',').pop()?.trim() ||
    'unknown'
  );
}

const invalidRequest = () =>
  NextResponse.json({ error: 'Invalid request.', code: 'VERIFY_REQUEST_INVALID' }, { status: 400, headers: HEADERS });

const respond = (body: Record<string, unknown>) => NextResponse.json(body, { headers: HEADERS });

const valid = (document: SignedReportDeclaration | SignedFileReceipt, keyStatus: string) =>
  respond({ result: 'valid', keyStatus, document });

const checked = (document: SignedReportDeclaration | SignedFileReceipt, check: DeclarationCheck) =>
  check.result === 'valid' ? valid(document, check.key.status ?? 'active') : respond({ result: check.result });

/** Respuesta a una consulta a la base, por versión o por archivo. */
function answer(
  found: Awaited<ReturnType<typeof lookupReportSignature>> | Awaited<ReturnType<typeof lookupFileReceipt>>,
) {
  if (!found.ok) {
    if (found.reason === 'not_found') return respond({ result: 'invalid' });
    return NextResponse.json(
      { error: 'Verification unavailable.', code: 'VERIFY_UNAVAILABLE' },
      { status: 503, headers: HEADERS },
    );
  }
  const { stored } = found;
  return stored.state === 'valid' ? valid(stored.signed, stored.keyStatus) : respond({ result: stored.state });
}

export async function POST(req: Request) {
  const rate = await checkRateLimitDynamic(`verificar:${edgeIp(req)}`, REQUESTS_PER_MINUTE);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please try again later.', code: 'RATE_LIMITED' },
      { status: 429, headers: { ...HEADERS, 'Retry-After': String(rate.resetSeconds) } },
    );
  }

  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_CHARS) return invalidRequest();
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_CHARS) return invalidRequest();
    body = JSON.parse(text);
  } catch {
    return invalidRequest();
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return invalidRequest();
  const input = body as Record<string, unknown>;

  if ('declaration' in input || 'signature' in input) {
    const version = parseSignedDeclaration(input);
    if (version) return checked(version, checkSignedDeclaration(version, getPublishedKeys()));
    const receipt = parseSignedFileReceipt(input);
    if (receipt) return checked(receipt, checkSignedFileReceipt(receipt, getPublishedKeys()));
    return respond({ result: 'invalid' });
  }

  if ('fileSha256' in input) {
    const sha = typeof input.fileSha256 === 'string' ? input.fileSha256.toLowerCase() : '';
    if (!SHA256_HEX.test(sha)) return invalidRequest();
    return answer(await lookupFileReceipt(sha));
  }

  let target: { reportId: string; hash: string };
  if ('code' in input) {
    const decoded = typeof input.code === 'string' ? decodeVerificationCode(input.code) : null;
    if (!decoded) return invalidRequest();
    target = { reportId: decoded.reportId, hash: decoded.hashPrefix };
  } else {
    const parsed = parseReportRef({ reportId: input.reportId, reportHash: input.reportHash });
    if (parsed.kind !== 'ok') return invalidRequest();
    target = { reportId: parsed.ref.reportId, hash: parsed.ref.reportHash };
  }

  return answer(await lookupReportSignature(target));
}
