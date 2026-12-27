import { NextResponse } from 'next/server';
import { checkRateLimitDynamic } from '@/lib/security/rate-limit';
import { getPublishedKeys } from '@/lib/security/pqc/hybrid-signature';
import { parseReportRef } from '@/lib/reports/report-ref';
import { lookupReportSignature } from '@/lib/reports/report-signature-lookup';
import {
  checkSignedDeclaration,
  decodeVerificationCode,
  parseSignedDeclaration,
  type SignedReportDeclaration,
} from '@/lib/reports/signed-declaration';

// ---------------------------------------------------------------------------
// POST /api/verificar — verificación pública de la firma de un informe
// ---------------------------------------------------------------------------
// Sin sesión: la usa quien recibió el documento. Acepta UNA de estas entradas:
//   { code }                     código impreso en el PDF o el Excel
//   { reportId, reportHash }     identificador y huella impresos
//   { declaration, signature }   el JSON de verificación (no consulta la base)
//
// Respuesta: { result } con
//   valid        las dos firmas verifican; incluye el JSON de verificación,
//                que no lleva nombre, NIT ni cifras
//   invalid      no corresponde a ninguna versión emitida, o la firma no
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

const valid = (document: SignedReportDeclaration, keyStatus: string) =>
  respond({ result: 'valid', keyStatus, document });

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
    const signed = parseSignedDeclaration(input);
    if (!signed) return respond({ result: 'invalid' });
    const check = checkSignedDeclaration(signed, getPublishedKeys());
    if (check.result === 'valid') return valid(signed, check.key.status ?? 'active');
    return respond({ result: check.result });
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

  const found = await lookupReportSignature(target);
  if (!found.ok) {
    if (found.reason === 'not_found') return respond({ result: 'invalid' });
    return NextResponse.json(
      { error: 'Verification unavailable.', code: 'VERIFY_UNAVAILABLE' },
      { status: 503, headers: HEADERS },
    );
  }
  const { stored } = found;
  if (stored.state === 'valid') return valid(stored.signed, stored.keyStatus);
  return respond({ result: stored.state });
}
