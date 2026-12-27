/**
 * GET /api/erp/status — programas contables que la empresa tiene conectados.
 *
 * Lista blanca: sólo se leen de la base las columnas que se muestran. El
 * secreto cifrado y los metadatos de acceso no salen de la tabla.
 */
import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { requireAuthSession } from '@/lib/auth/require-session';
import { workspaceAuthResponse } from '@/lib/auth/workspace-auth-response';
import { getDb } from '@/lib/db/client';
import { erpCredentials } from '@/lib/db/schema';
import { getOrCreateWorkspace } from '@/lib/db/workspace';
import { ERP_PROVIDERS } from '@/lib/erp/registry';
import type { ERPProvider } from '@/lib/erp/types';

export async function GET() {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;

  try {
    const workspace = await getOrCreateWorkspace();
    const rows = await getDb()
      .select({
        id: erpCredentials.id,
        provider: erpCredentials.provider,
        label: erpCredentials.label,
        connectedAt: erpCredentials.createdAt,
        updatedAt: erpCredentials.updatedAt,
      })
      .from(erpCredentials)
      .where(eq(erpCredentials.workspaceId, workspace.id))
      .orderBy(asc(erpCredentials.createdAt));

    return NextResponse.json(
      {
        connections: rows.map((r) => ({
          ...r,
          name: ERP_PROVIDERS[r.provider as ERPProvider]?.name ?? r.provider,
        })),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    const unauth = workspaceAuthResponse(err);
    if (unauth) return unauth;
    console.error('[erp-status]', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'connections_unavailable' }, { status: 500 });
  }
}
