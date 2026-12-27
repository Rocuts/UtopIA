import 'server-only';
import { NextResponse } from 'next/server';
import { workspaceAuthResponse } from '@/lib/auth/workspace-auth-response';
import { getOrCreateWorkspace } from '@/lib/db/workspace';
import { getRecentLog } from '@/lib/notifications/repository';
import { requireAuthSession } from '@/lib/auth/require-session';

// ---------------------------------------------------------------------------
// GET /api/notifications/log
//
// Returns the last 30 days of notification log entries for the workspace.
// Used by AlertDashboard to display the "Notificaciones recientes" section.
// ---------------------------------------------------------------------------

export async function GET() {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;

  try {
    const workspace = await getOrCreateWorkspace();
    const items = await getRecentLog(workspace.id, 30);
    return NextResponse.json({ items });
  } catch (err) {
    const unauth = workspaceAuthResponse(err);
    if (unauth) return unauth;
    console.error('[api/notifications/log] GET error', err);
    return NextResponse.json({ error: 'internal_error' }, { status: 500 });
  }
}
