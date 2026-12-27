// ---------------------------------------------------------------------------
// Quién pide y sobre qué empresas. Única puerta de las rutas /api/privacidad.
//
// Respeta la resolución de tenant de src/lib/db/workspace.ts:
//   Fase 1 (sin auth): la empresa es la de la cookie anónima; no hay usuario.
//   Fase 2 (con auth): hace falta sesión válida; las empresas son las del
//     usuario. Puede no tener ninguna todavía (recién registrado).
// ---------------------------------------------------------------------------

import 'server-only';
import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { and, eq, inArray, isNull, or, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

import { isAuthConfigured } from '@/lib/auth/enabled';
import { requireAuthSession } from '@/lib/auth/require-session';
import { getDb } from '@/lib/db/client';
import { workspaces } from '@/lib/db/schema';
import { requireWorkspace } from '@/lib/db/workspace';

export interface Titular {
  /** null en la fase anónima. */
  usuario: { id: string; email: string; name: string } | null;
  /** Empresas del titular; la primera es la activa. */
  workspaceIds: string[];
}

type Resultado = { ok: true; titular: Titular } | { ok: false; response: NextResponse };

const sinTitular = (): Resultado => ({
  ok: false,
  response: NextResponse.json({ error: 'no_autenticado' }, { status: 401 }),
});

/**
 * @param estricto lee la sesión de la base y no de su copia en la cookie. Se usa
 *   antes de una supresión: una sesión ya revocada no debe poder ejecutarla.
 */
export async function resolverTitular({ estricto = false } = {}): Promise<Resultado> {
  const gate = await requireAuthSession();
  if (!gate.ok) return { ok: false, response: gate.response };

  if (!isAuthConfigured()) {
    const ws = await requireWorkspace();
    return ws ? { ok: true, titular: { usuario: null, workspaceIds: [ws.id] } } : sinTitular();
  }

  const { auth } = await import('@/lib/auth/config');
  const sesion = await auth.api
    .getSession({
      headers: await headers(),
      ...(estricto ? { query: { disableCookieCache: true } } : {}),
    })
    .catch(() => null);
  if (!sesion) return sinTitular();

  const { id, email, name } = sesion.user;
  const filas = await getDb()
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.userId, id))
    .orderBy(workspaces.createdAt);
  return {
    ok: true,
    titular: { usuario: { id, email, name }, workspaceIds: filas.map((f) => f.id) },
  };
}

/**
 * Filas de un titular en una tabla con `user_id` y `workspace_id`.
 *
 * Con usuario: las suyas, y las anónimas de una empresa que luego reclamó. Sin
 * usuario: sólo las anónimas de su empresa, nunca las de una cuenta.
 */
export function perteneceA(
  t: Titular,
  tabla: { userId: PgColumn; workspaceId: PgColumn },
): SQL | undefined {
  const anonimas = t.workspaceIds.length
    ? and(isNull(tabla.userId), inArray(tabla.workspaceId, t.workspaceIds))
    : undefined;
  return t.usuario ? or(eq(tabla.userId, t.usuario.id), anonimas) : anonimas;
}
