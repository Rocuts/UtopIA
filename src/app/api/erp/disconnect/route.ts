/**
 * POST /api/erp/disconnect { id } — borra la credencial guardada de la empresa.
 *
 * Ninguna tabla apunta a `erp_credentials`: asientos, balances, informes y
 * equivalencias de cuentas quedan como están. Sin la fila, la lectura manual,
 * el asistente, la tarea programada y los avisos del ERP dejan de encontrarla.
 */
import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { requireAuthSession } from '@/lib/auth/require-session';
import { workspaceAuthResponse } from '@/lib/auth/workspace-auth-response';
import { logApiActivity } from '@/lib/db/activity-log';
import { getDb } from '@/lib/db/client';
import { erpCredentials } from '@/lib/db/schema';
import { getOrCreateWorkspace } from '@/lib/db/workspace';

const bodySchema = z.object({ id: z.string().uuid() });

export async function POST(req: Request) {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'invalid_request' }, { status: 400 });

  try {
    const workspace = await getOrCreateWorkspace();
    // El filtro por empresa va en el mismo DELETE: ajena e inexistente dan 404.
    const [removed] = await getDb()
      .delete(erpCredentials)
      .where(and(eq(erpCredentials.id, parsed.data.id), eq(erpCredentials.workspaceId, workspace.id)))
      .returning({ provider: erpCredentials.provider });
    if (!removed) return NextResponse.json({ error: 'not_found' }, { status: 404 });

    void logApiActivity(req, {
      category: 'erp',
      action: 'erp.disconnected',
      message: `Conexión con ${removed.provider} eliminada`,
      workspaceId: workspace.id,
      statusCode: 200,
      resourceType: 'erp_credential',
      resourceId: removed.provider,
    });
    return NextResponse.json({ provider: removed.provider });
  } catch (err) {
    const unauth = workspaceAuthResponse(err);
    if (unauth) return unauth;
    console.error('[erp-disconnect]', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'disconnect_failed' }, { status: 500 });
  }
}
