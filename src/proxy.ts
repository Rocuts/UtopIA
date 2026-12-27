import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_PASE } from '@/lib/acceso/pase';
import { decidirEntrada } from '@/lib/acceso/puerta';
import { isAuthConfigured } from '@/lib/auth/enabled';

// ---------------------------------------------------------------------------
// Auth protection (BetterAuth phased rollout — 2026-06-05)
// Phase 1 (auth not configured): no-op. Phase 2 (supported secret set): workspace
// pages redirect to /login; protected API routes return 401. Checked here
// because the proxy runs before any Node module that requires pg.Pool.
// ---------------------------------------------------------------------------

const PROTECTED_PAGES = ['/workspace'];
// NOTE: this cookie-PRESENCE gate is only a cheap pre-filter (the cookie value
// is NOT validated here — the Edge proxy can't reach the DB). The REAL session
// validation lives in `requireAuthSession()` (src/lib/auth/require-session.ts),
// wired at the top of each protected route handler.
const PROTECTED_APIS = [
  '/api/chat',
  '/api/financial-report',
  '/api/sentinel',
  '/api/financial-audit',
  '/api/fiscal-audit-opinion',
  '/api/tax-planning',
  '/api/transfer-pricing',
  '/api/tax-reconciliation',
  '/api/business-valuation',
  '/api/feasibility-study',
  '/api/financial-quality',
  '/api/escudo',
  '/api/escudo-survival',
  '/api/repair-chat',
  '/api/realtime',
  '/api/upload',
  '/api/erp',
  '/api/accounting',
  '/api/pyme',
  '/api/rag',
  '/api/web-search',
];
// Server-to-server endpoints exempt from the auth cookie gate — same pattern
// as CSRF_ALLOWLIST below. Each authenticates with its own secret inside the
// route handler:
//   /api/erp/webhook/*          → X-Webhook-Token signature
//   /api/cron/*                 → Bearer CRON_SECRET
//   /api/notifications/dispatch → internal dispatch secret
const AUTH_EXEMPT_APIS: readonly string[] = [
  '/api/erp/webhook/',
  '/api/cron/',
  '/api/notifications/dispatch',
  // API público de clientes: autentica con su propia llave (Bearer utop_sk_*)
  // dentro de withApiV1 — nunca con la cookie de sesión del navegador.
  '/api/v1/',
];
const PUBLIC_PREFIXES = ['/api/auth', '/login', '/signup', '/_next', '/favicon'];

function routeAuthKind(pathname: string): 'page' | 'api' | false {
  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return false;
  if (AUTH_EXEMPT_APIS.some((p) => pathname.startsWith(p))) return false;
  if (PROTECTED_PAGES.some((p) => pathname.startsWith(p))) return 'page';
  if (PROTECTED_APIS.some((p) => pathname.startsWith(p))) return 'api';
  return false;
}

function hasSessionCookie(req: NextRequest): boolean {
  return Boolean(
    req.cookies.get('better-auth.session_token') ??
      req.cookies.get('__Secure-better-auth.session_token'),
  );
}

/**
 * Next.js 16 Proxy (formerly middleware.ts).
 *
 * Responsibilities for /api/*:
 *  1. Rate limiting — Vercel WAF via `@vercel/firewall` `checkRateLimit` when
 *     a rate-limit rule with the matching ID exists in the project firewall
 *     dashboard. We ALSO keep an in-memory per-process fallback as defense in
 *     depth and for local development (Fluid Compute may run multiple
 *     instances; the WAF is the source of truth in production).
 *  2. CSRF protection — Origin header check, fail-closed for mutating
 *     methods. Server-to-server endpoints that legitimately don't carry
 *     Origin (e.g. /api/cron/*) are explicitly allowlisted.
 *  3. Security headers — X-Content-Type-Options, X-Request-Id.
 *
 * Migration notes (vs the old src/middleware.ts):
 *  - File renamed `middleware.ts` -> `proxy.ts` (Next 16 convention).
 *  - Function renamed `middleware` -> `proxy`.
 *  - CSRF is now FAIL-CLOSED when Origin is missing on mutating methods.
 *  - Rate limit is now identified per-route by `rateLimitId` so the Vercel
 *    WAF dashboard can override or augment without a redeploy.
 *  - More endpoints are explicitly listed in RATE_LIMITS (the old default of
 *    60/min was too generous for LLM-backed routes).
 */

// ---------------------------------------------------------------------------
// Vercel WAF — checkRateLimit. Dynamically imported so the proxy still works
// if the package is missing locally (e.g. before `npm install`).
// ---------------------------------------------------------------------------

type CheckRateLimitFn = (
  rateLimitId: string,
  options: { request: Request; rateLimitKey?: string },
) => Promise<{ rateLimited: boolean }>;

let _wafChecker: CheckRateLimitFn | null | undefined;

async function getWafChecker(): Promise<CheckRateLimitFn | null> {
  if (_wafChecker !== undefined) return _wafChecker;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mod: any = await import('@vercel/firewall');
    _wafChecker = (mod?.checkRateLimit ?? null) as CheckRateLimitFn | null;
  } catch {
    _wafChecker = null;
  }
  return _wafChecker;
}

// ---------------------------------------------------------------------------
// In-memory rate limiter (fallback / dev). Do NOT rely on this in
// multi-instance Fluid Compute. Configure Vercel WAF rules in the dashboard.
// ---------------------------------------------------------------------------

const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute

/**
 * Per-endpoint rate limits (requests per minute, per key).
 *
 * Tighter limits for LLM-backed routes (OCR, multi-agent pipelines) because
 * they cost real money per invocation. Pyme uploads run gpt-4o vision (~$0.015
 * per photo). Financial pipelines fan out to multiple agents at gpt-4o-mini.
 *
 * Cron endpoints are intentionally NOT rate-limited here — they are protected
 * by bearer token auth and run on a fixed schedule.
 */
const RATE_LIMITS: Record<string, number> = {
  // Chat / Q&A
  '/api/chat': 30,
  '/api/realtime': 30,
  '/api/repair-chat': 10,
  // Clave de acceso del modo sin base: pocos intentos por minuto.
  '/api/acceso': 6,
  '/api/repair-session': 30,
  '/api/rag': 30,
  '/api/web-search': 20,
  '/api/privacidad': 20,
  '/api/tools/sanction': 30,
  '/api/tools/calendar': 30,

  // Financial / advisory pipelines (LLM heavy, $$$)
  '/api/financial-report': 10,
  '/api/financial-audit': 10,
  '/api/financial-quality': 10,
  '/api/tax-planning': 10,
  '/api/transfer-pricing': 10,
  '/api/business-valuation': 10,
  '/api/fiscal-audit-opinion': 10,
  '/api/tax-reconciliation': 10,
  '/api/feasibility-study': 10,
  '/api/escudo-survival': 10,
  // Lectura del último balance, sin IA: la pide cada pantalla. DEBE ir antes de
  // '/api/escudo/fiscal' (gana el primer prefijo).
  '/api/escudo/fiscal-anchor': 60,
  '/api/escudo/fiscal': 10,

  // Centinela a demanda: recalcula el balance y puede enviar correo.
  '/api/sentinel/check': 10,

  // Document ingestion (OCR, parsing)
  // NOTE: '/api/upload/blob-token' MUST precede '/api/upload' — prefix match
  // is first-wins in insertion order (rateLimitId: api_api_upload_blob_token).
  '/api/upload/blob-token': 20,
  '/api/upload': 20,
  '/api/pyme/uploads': 20,
  '/api/pyme/entries': 60,
  '/api/pyme/books': 60,
  '/api/pyme/empleados': 60,
  '/api/pyme/tax-calculations': 30,
  '/api/pyme/reports/monthly': 5,

  // ERP integrations (sensitive — credentials)
  '/api/erp/connect': 5,
  '/api/erp/disconnect': 10,
  '/api/erp/status': 60,
  '/api/erp/providers': 60,
  '/api/erp/sync': 10,
  // ERP webhook receivers: 60/min per source IP is generous for real ERP
  // push traffic but still provides a backstop against replay attacks.
  '/api/erp/webhook': 60,

  // Workspace bootstrap
  '/api/workspace': 60,

  // Verificación pública de firmas de informes (sin sesión).
  '/api/verificar': 20,

  // API público de clientes (backstop por IP; la cuota REAL es por llave
  // dentro del handler — rpm_read/rpm_write de api_keys).
  '/api/v1': 120,

  // Stripe webhook (server-to-server; authenticity = HMAC signature inside
  // the handler). 60/min is generous for real subscription traffic but caps
  // replay floods. NOTE: must precede any broader '/api/auth' entry if one is
  // ever added — prefix match is first-wins in insertion order.
  '/api/auth/stripe/webhook': 60,

  // Future Ola 1 (núcleo contable). Listed pre-emptively so when these
  // routes ship they ALREADY have explicit limits instead of inheriting
  // the default and getting hammered.
  '/api/accounting/journal': 30,
  '/api/accounting/opening-balance': 5,
  '/api/accounting/accounts': 60,
};
const DEFAULT_RATE_LIMIT = 60;

/**
 * Tope de cuerpo por ruta (bytes de `content-length`). Primera capa barata: se
 * rechaza antes de que el handler reserve memoria. Un cuerpo sin longitud
 * declarada sigue acotado por la plataforma (4,5 MB por Function) y, donde
 * importa, por el propio handler. Prefijo más largo primero.
 */
const KB = 1024;
const MB = 1024 * KB;
const DEFAULT_BODY_LIMIT = 5 * MB; // balances en texto y varios informes en JSON
const BODY_LIMITS: ReadonlyArray<readonly [string, number]> = [
  ['/api/acceso', 4 * KB],
  ['/api/upload/blob-token', 64 * KB],
  ['/api/upload', 101 * MB], // multipart heredado: archivo de 100 MB + campos
  ['/api/pyme/uploads', 5 * MB],
  ['/api/pyme/', 1 * MB],
  ['/api/accounting/opening-balance', 6 * MB], // archivo de 5 MB + campos
  ['/api/accounting/banking/imports', 7 * MB], // 5 MB en base64
  ['/api/accounting/', 2 * MB],
  ['/api/sentinel/', 64 * KB],
  ['/api/notifications/', 64 * KB],
  ['/api/workspace', 256 * KB],
  ['/api/erp/webhook/', 1 * MB],
  ['/api/erp/', 256 * KB],
  ['/api/cron/', 64 * KB],
  // /api/v1 responde problem+json: su tope (2 MB) lo aplica withApiV1.
];

function bodyLimitFor(pathname: string): number {
  return BODY_LIMITS.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? DEFAULT_BODY_LIMIT;
}

/**
 * Endpoints that legitimately receive server-to-server traffic with no
 * `Origin` header. Vercel cron jobs hit these with a bearer token + no
 * browser origin; rejecting them on origin-grounds would break the schedule.
 *
 * Wildcards via prefix-match. Add NEW server-to-server endpoints (webhooks
 * etc.) here EXPLICITLY rather than loosening the global rule.
 */
const CSRF_ALLOWLIST: readonly string[] = [
  '/api/cron/',
  // WS6: internal server-to-server dispatch (called by WS5 workflow, no browser Origin).
  '/api/notifications/dispatch',
  // ERP webhook receivers: external ERP servers POST without an Origin header.
  // Token auth (X-Webhook-Token) is enforced inside the route handler itself.
  // Rate limiting is still applied by the proxy (see RATE_LIMITS below).
  '/api/erp/webhook/',
  // Stripe webhook (@better-auth/stripe, mounted under the BetterAuth
  // catch-all): Stripe servers POST without an Origin header. Authenticity is
  // enforced inside the plugin via HMAC signature (STRIPE_WEBHOOK_SECRET).
  '/api/auth/stripe/webhook',
  // API público de clientes (server-to-server): los ERPs no mandan Origin por
  // diseño. La autenticidad la da la llave Bearer dentro del handler
  // (withApiV1) y el rate limit sigue aplicando (RATE_LIMITS abajo).
  '/api/v1/',
  // Verificación pública de firmas: la consultan sistemas de terceros sin
  // Origin. No lee cookies ni modifica estado, así que no hay nada que un
  // origen ajeno pueda falsificar; el rate limit sigue aplicando.
  '/api/verificar',
];

function getRateLimitConfig(pathname: string): { limit: number; id: string } {
  for (const [prefix, limit] of Object.entries(RATE_LIMITS)) {
    if (pathname.startsWith(prefix)) {
      // Convert "/api/financial-audit" -> "api_financial_audit"
      const id = `api${prefix.replace(/\//g, '_').replace(/-/g, '_')}`;
      return { limit, id };
    }
  }
  return { limit: DEFAULT_RATE_LIMIT, id: 'api_default' };
}

function isInMemoryLimited(key: string, limit: number): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(key);

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }

  entry.count++;
  return entry.count > limit;
}

// Periodic cleanup to avoid memory leaks (every 5 minutes).
// Only meaningful in long-lived Fluid Compute instances; harmless otherwise.
if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of rateLimitMap) {
      if (now > entry.resetAt) rateLimitMap.delete(key);
    }
  }, 5 * 60_000);
}

function isCsrfAllowlisted(pathname: string): boolean {
  return CSRF_ALLOWLIST.some((prefix) => pathname.startsWith(prefix));
}

// ---------------------------------------------------------------------------
// Proxy entrypoint
// ---------------------------------------------------------------------------

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // -------------------------------------------------------------------------
  // CSP with per-request nonce (replaces 'unsafe-inline' for scripts).
  //
  // Folded into proxy.ts from the short-lived src/middleware.ts that origin/main
  // introduced — Next 16 forbids having BOTH a middleware and a proxy file, and
  // proxy.ts IS the Next 16 replacement for middleware. The x-nonce request
  // header is how the App Router reads the nonce during render to stamp its
  // inline bootstrap scripts. Applied to page responses (and, harmlessly, API
  // responses) below.
  // -------------------------------------------------------------------------
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isProd = process.env.NODE_ENV === 'production';
  const cspConnectSrc = [
    "'self'",
    'https://api.openai.com',
    'wss://api.openai.com',
    'https://api.tavily.com',
    'https://api.cohere.com',
    'https://*.neon.tech',
    'wss://*.neon.tech',
    'https://*.public.blob.vercel-storage.com',
    ...(isProd ? [] : ['http://192.168.40.67:*', 'ws://192.168.40.67:*']),
  ].join(' ');
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'${isProd ? '' : " 'unsafe-eval'"}`,
    // fonts.googleapis.com/gstatic.com: el reporte HTML v10.1 (spec §10) carga
    // Source Serif 4 + Inter + IBM Plex Mono desde Google Fonts; el iframe srcDoc
    // de HtmlReportViewer hereda esta CSP — sin estos orígenes el preview in-app
    // renderiza con Georgia/system-ui (inconsistencia visual vs HTML descargado).
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    `connect-src ${cspConnectSrc}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "upgrade-insecure-requests",
  ].join('; ');

  // -------------------------------------------------------------------------
  // Modo sin base de datos: entrada con clave y rutas apagadas.
  // -------------------------------------------------------------------------
  const entrada = decidirEntrada({
    ruta: pathname,
    busqueda: req.nextUrl.search,
    metodo: req.method,
    pase: req.cookies.get(COOKIE_PASE)?.value,
  });
  if (entrada.tipo === 'ir') return NextResponse.redirect(new URL(entrada.a, req.url));
  if (entrada.tipo === 'responder') return NextResponse.json(entrada.cuerpo, { status: entrada.status });

  // -------------------------------------------------------------------------
  // 0. Auth check (phase-gated — active when any supported auth secret is set).
  // -------------------------------------------------------------------------
  if (isAuthConfigured()) {
    const kind = routeAuthKind(pathname);
    if (kind && !hasSessionCookie(req)) {
      if (kind === 'api') {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const loginUrl = new URL('/login', req.url);
      loginUrl.searchParams.set('next', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  // Restrict remaining checks (CSRF, rate limit) to /api/* only. Page requests
  // still get the CSP + nonce applied here (the x-nonce request header lets the
  // App Router nonce its inline scripts during render).
  if (!pathname.startsWith('/api/')) {
    const requestHeaders = new Headers(req.headers);
    requestHeaders.set('x-nonce', nonce);
    const pageResponse = NextResponse.next({
      request: { headers: requestHeaders },
    });
    pageResponse.headers.set('Content-Security-Policy', csp);
    pageResponse.headers.set('X-Content-Type-Options', 'nosniff');
    return pageResponse;
  }

  // -------------------------------------------------------------------------
  // 1. CSRF / Origin check for mutating methods (fail-closed).
  //
  // The old middleware allowed requests with no Origin header through. That
  // bypasses CSRF entirely for any client willing to omit Origin. We now
  // require Origin on POST/PUT/PATCH/DELETE except for explicit
  // server-to-server allowlist entries.
  // -------------------------------------------------------------------------
  const isMutating =
    req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS';

  if (isMutating && !isCsrfAllowlisted(pathname)) {
    const origin = req.headers.get('origin');
    const host = req.headers.get('host');

    if (!origin || !host) {
      return NextResponse.json(
        {
          error:
            'Cross-origin request blocked: missing Origin or Host header.',
        },
        { status: 403 },
      );
    }

    let originHost: string;
    try {
      originHost = new URL(origin).host;
    } catch {
      return NextResponse.json(
        { error: 'Cross-origin request blocked: malformed Origin header.' },
        { status: 403 },
      );
    }

    if (originHost !== host) {
      return NextResponse.json(
        { error: 'Cross-origin request blocked.' },
        { status: 403 },
      );
    }
  }

  // -------------------------------------------------------------------------
  // 2. Rate limiting.
  //
  // La clave es SOLO la IP. Antes incluía `utopia_workspace_id`, una cookie que
  // el cliente escribe: cada UUID nuevo era un bucket nuevo, así que un atacante
  // rotaba la cookie por request y anulaba a la vez el WAF (`rateLimitKey`) y el
  // limitador en memoria. Añadir un componente elegido por el atacante no ancla
  // la clave, la multiplica. La granularidad por ruta la sigue dando el sufijo
  // `:${pathname}` del backstop en memoria y el `rateLimitId` por-ruta del WAF.
  // La identidad de tenant volverá a la clave en fase 2, pero desde la sesión ya
  // validada dentro del handler — el proxy corre antes de que exista pg.Pool y
  // no puede verificar el workspace contra la DB.
  //
  // Orden de la IP invertido a propósito: `x-forwarded-for` es una cadena de
  // hops y su PRIMER elemento lo puede anteponer el cliente, reintroduciendo el
  // mismo bypass. En Vercel `x-real-ip` lo pone el edge y no es falsificable; el
  // último elemento de XFF es el fallback (el hop más cercano al edge), y
  // 'unknown' agrupa todo en un bucket único: fallar cerrado, no abierto.
  const ip =
    req.headers.get('x-real-ip') ||
    req.headers.get('x-forwarded-for')?.split(',').pop()?.trim() ||
    'unknown';
  const rateKey = ip;

  const { limit, id: rateLimitId } = getRateLimitConfig(pathname);

  // Vercel WAF (preferred). Only effective when a rule with the matching
  // `rateLimitId` is configured in the project firewall dashboard. If the
  // rule is absent, checkRateLimit returns `rateLimited: false` and we fall
  // through to the in-memory limiter. Failures (e.g. local dev without the
  // package) also fall through.
  const wafCheck = await getWafChecker();
  if (wafCheck) {
    try {
      const { rateLimited } = await wafCheck(rateLimitId, {
        request: req,
        rateLimitKey: rateKey,
      });
      if (rateLimited) {
        return NextResponse.json(
          { error: 'Too many requests. Please try again later.' },
          { status: 429 },
        );
      }
    } catch {
      // Swallow — fall through to the in-memory limiter so a WAF outage
      // doesn't take the API down.
    }
  }

  // In-memory backstop (per-process; not authoritative across instances).
  if (isInMemoryLimited(`${rateKey}:${pathname}`, limit)) {
    return NextResponse.json(
      { error: 'Too many requests. Please try again later.' },
      { status: 429 },
    );
  }

  if (
    !pathname.startsWith('/api/v1/') &&
    Number(req.headers.get('content-length') ?? 0) > bodyLimitFor(pathname)
  ) {
    return NextResponse.json({ error: 'payload_too_large' }, { status: 413 });
  }

  // -------------------------------------------------------------------------
  // 3. Security headers on the API response.
  // -------------------------------------------------------------------------
  // Un solo request-id por request: se propaga al handler como request header
  // `x-request-id` (mismo patrón que x-nonce) para que /api/v1 lo eche en los
  // cuerpos problem+json y en logs, y sale en la respuesta con el MISMO valor
  // — antes aquí se generaba un UUID distinto al del handler y la correlación
  // soporte ↔ logs era imposible.
  const requestId = crypto.randomUUID();
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-request-id', requestId);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Request-Id', requestId);
  response.headers.set('Content-Security-Policy', csp);

  return response;
}

export const config = {
  // /api/* — rate limiting, CSRF, security headers.
  // /workspace/* and /login /signup — auth redirect gate.
  // Static assets (_next/static, _next/image, favicons) are excluded.
  matcher: [
    '/api/:path*',
    '/workspace/:path*',
    '/login',
    '/signup',
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)).*)',
  ],
};
