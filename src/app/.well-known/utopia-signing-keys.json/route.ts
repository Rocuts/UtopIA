import { HYBRID_SIGNATURE_ALG, getPublishedKeys, toBase64Url } from '@/lib/security/pqc/hybrid-signature';

// ─── GET /.well-known/utopia-signing-keys.json ──────────────────────────────
// Claves públicas con las que se verifican las firmas de integridad de los
// informes: la activa y las retiradas. Sólo material público. Sin semilla
// configurada responde una lista vacía (la plataforma no firma).
// Formato y verificación: docs/security/FIRMA_INFORMES.md.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 15;

export async function GET() {
  const body = {
    format: 'utopia.signing-keys.v1',
    keys: getPublishedKeys().map((k) => ({
      kid: k.kid,
      status: k.status,
      alg: HYBRID_SIGNATURE_ALG,
      ed25519: toBase64Url(k.ed25519),
      mlDsa65: toBase64Url(k.mlDsa65),
    })),
  };
  return new Response(JSON.stringify(body), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=300',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
