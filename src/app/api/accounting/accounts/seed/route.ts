import { NextResponse } from 'next/server';
import { workspaceAuthResponse } from '@/lib/auth/workspace-auth-response';
import { getOrCreateWorkspace } from '@/lib/db/workspace';
import {
  seedPucForWorkspace,
  AccountConflictError,
} from '@/lib/accounting/chart-of-accounts';
import { requireAuthSession } from '@/lib/auth/require-session';

// ---------------------------------------------------------------------------
// POST /api/accounting/accounts/seed
// ---------------------------------------------------------------------------
// Inserta el catálogo PUC PYMES (Decreto 2706/2012 + 2420/2015 Anexo 2) en
// el workspace activo. Idempotente: ON CONFLICT (workspace_id, code) DO
// NOTHING. Llamarlo dos veces no duplica filas.
//
// Devuelve `{ inserted, skipped, total }`. Útil para que el cliente decida
// si onboarding terminó (`inserted === 0` ⇒ ya estaba sembrado).
//
// Body: ninguno requerido. POST sin payload está OK.
// ---------------------------------------------------------------------------

// Sembrar el PUC ejecuta una transacción con varios cientos de INSERTs.
// 60s del default es suficiente; lo dejamos explícito por documentación.
export const maxDuration = 60;

export async function POST() {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;

  try {
    const ws = await getOrCreateWorkspace();
    const result = await seedPucForWorkspace(ws.id);
    return NextResponse.json({
      ok: true,
      workspaceId: ws.id,
      ...result,
    });
  } catch (err) {
    const unauth = workspaceAuthResponse(err);
    if (unauth) return unauth;
    if (err instanceof AccountConflictError) {
      return NextResponse.json(
        { ok: false, error: 'conflict', message: err.message },
        { status: 409 },
      );
    }
    const msg = err instanceof Error ? err.message : 'internal_error';
    // Si el seed catalog no existe todavía (Agente 1.A no ha terminado),
    // devolvemos 503 — la API existe pero la dependencia no está lista.
    if (msg.includes('Catálogo PUC PYMES no encontrado')) {
      return NextResponse.json(
        { ok: false, error: 'seed_unavailable', message: msg },
        { status: 503 },
      );
    }
    console.error('[accounting/accounts/seed][POST]', err);
    // Mensaje genérico al cliente: `err.message` de drizzle/pg incluye la
    // query SQL completa — el detalle queda solo en el log del servidor.
    return NextResponse.json(
      { ok: false, error: 'internal_error' },
      { status: 500 },
    );
  }
}
