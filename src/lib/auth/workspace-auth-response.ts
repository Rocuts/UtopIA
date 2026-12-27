import { NextResponse } from 'next/server';

// ---------------------------------------------------------------------------
// Traducción única de «no hay tenant porque no hay sesión» a HTTP 401.
//
// `getOrCreateWorkspace()` lanza `WorkspaceAuthRequiredError` en fase 2 cuando
// la sesión no es válida (p. ej. caduca entre `requireAuthSession()` y la
// resolución del workspace). Es un fallo de autenticación, no del servidor: el
// cliente debe volver a iniciar sesión, no reintentar un 500.
//
// Se reconoce por `name` y no por `instanceof` para no arrastrar aquí el
// módulo del workspace (`server-only`, pg) y tolerar copias del módulo entre
// bundles. Cuerpo idéntico al de `requireAuthSession()`.
//
// Uso (primera línea del `catch`):
//   const unauth = workspaceAuthResponse(err);
//   if (unauth) return unauth;
// ---------------------------------------------------------------------------

export function workspaceAuthResponse(err: unknown): NextResponse | null {
  if (!(err instanceof Error) || err.name !== 'WorkspaceAuthRequiredError') return null;
  return NextResponse.json(
    { error: 'Authentication required.' },
    { status: 401, headers: { 'Cache-Control': 'no-store' } },
  );
}
