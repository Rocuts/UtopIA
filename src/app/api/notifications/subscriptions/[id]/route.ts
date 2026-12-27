import 'server-only';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { workspaceAuthResponse } from '@/lib/auth/workspace-auth-response';
import { getOrCreateWorkspace } from '@/lib/db/workspace';
import * as repo from '@/lib/notifications/repository';
import { eventsSchema, toEmailSubscription } from '@/lib/notifications/subscriptions';
import { requireAuthSession } from '@/lib/auth/require-session';

// ---------------------------------------------------------------------------
// PATCH /api/notifications/subscriptions/[id]  { events }
//
// Cambia qué avisos recibe un correo de la lista. No lo activa ni le escribe.
//
// DELETE /api/notifications/subscriptions/[id]
//
// Soft-deletes a subscription (sets active=false). NEVER hard-deletes because
// notification_log rows reference subscription_id for audit integrity.
// Ownership is verified: subscription.workspace_id must match the cookie workspace.
// ---------------------------------------------------------------------------

type Context = { params: Promise<{ id: string }> };

const PatchSchema = z.object({ events: eventsSchema });
const isUuid = (id: string) => z.string().uuid().safeParse(id).success;

export async function PATCH(req: NextRequest, { params }: Context) {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;

  try {
    const workspace = await getOrCreateWorkspace();

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
    }
    const parsed = PatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'validation_error', details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { id } = await params;
    const sub = isUuid(id) ? await repo.findSubscriptionById(id) : null;
    // Ajena, inexistente o ya quitada (inactiva y sin eventos): la misma respuesta.
    if (!sub || sub.workspaceId !== workspace.id || (!sub.active && sub.events.length === 0)) {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }

    const row = await repo.updateSubscriptionEvents(id, workspace.id, parsed.data.events);
    if (!row) return NextResponse.json({ error: 'not_found' }, { status: 404 });
    return NextResponse.json({ subscription: toEmailSubscription(row) });
  } catch (err) {
    const unauth = workspaceAuthResponse(err);
    if (unauth) return unauth;
    console.error('[api/notifications/subscriptions/[id]] PATCH error', err);
    return NextResponse.json({ error: 'internal_error' }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: Context,
) {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;

  const { id } = await params;

  if (!id) {
    return NextResponse.json({ error: 'missing_id' }, { status: 400 });
  }

  try {
    const workspace = await getOrCreateWorkspace();

    // Verify ownership before mutating.
    const sub = isUuid(id) ? await repo.findSubscriptionById(id) : null;
    // Ajena e inexistente responden igual: un 403 confirmaría que el id existe.
    if (!sub || sub.workspaceId !== workspace.id) {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }

    // Soft delete — audit log integrity preserved.
    await repo.updateSubscriptionActive(id, workspace.id, false);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const unauth = workspaceAuthResponse(err);
    if (unauth) return unauth;
    console.error('[api/notifications/subscriptions/[id]] DELETE error', err);
    return NextResponse.json({ error: 'internal_error' }, { status: 500 });
  }
}
