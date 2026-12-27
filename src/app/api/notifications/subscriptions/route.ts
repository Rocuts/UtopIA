import 'server-only';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { workspaceAuthResponse } from '@/lib/auth/workspace-auth-response';
import { getOrCreateWorkspace } from '@/lib/db/workspace';
import { dispatchedEvents, isEmailDeliveryReady } from '@/lib/notifications/availability';
import { requestConfirmation } from '@/lib/notifications/confirmation';
import * as repo from '@/lib/notifications/repository';
import type { EmailSubscriptionList } from '@/lib/notifications/subscription-events';
import { eventsSchema, MAX_SUBSCRIPTIONS, toEmailSubscription } from '@/lib/notifications/subscriptions';
import { requireAuthSession } from '@/lib/auth/require-session';

// ---------------------------------------------------------------------------
// GET  /api/notifications/subscriptions — correos de la empresa, si el servidor
//      puede enviar (`delivery`) y qué eventos se despachan (`events`).
// POST /api/notifications/subscriptions — agrega un correo, o cambia los eventos
//      del que ya estaba. Uno nuevo queda sin confirmar y se le pide aceptar;
//      repetir el POST vuelve a pedirlo, dentro de los topes de confirmation.ts.
//
// MVP: only `channel === 'email'` is accepted. web_push and whatsapp are
// rejected with 400 channel_disabled_in_mvp (D3 decision).
// ---------------------------------------------------------------------------

const CreateSubscriptionSchema = z.object({
  channel: z.enum(['email', 'web_push', 'whatsapp']),
  email: z.string().trim().toLowerCase().max(254).email().optional(),
  events: eventsSchema,
  label: z.string().max(128).optional(),
});

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;

  try {
    const workspace = await getOrCreateWorkspace();
    const rows = await repo.listEmailSubscriptions(workspace.id);
    const body: EmailSubscriptionList = {
      items: rows.map(toEmailSubscription),
      delivery: isEmailDeliveryReady(),
      events: dispatchedEvents(),
    };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (err) {
    const unauth = workspaceAuthResponse(err);
    if (unauth) return unauth;
    console.error('[api/notifications/subscriptions] GET error', err);
    return NextResponse.json({ error: 'internal_error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const parsed = CreateSubscriptionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'validation_error', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { channel, email, events, label } = parsed.data;

  // MVP: only email channel is supported (D3 decision).
  if (channel !== 'email') {
    return NextResponse.json(
      {
        error: 'channel_disabled_in_mvp',
        message:
          'Solo el canal email está disponible en esta versión. Web Push y WhatsApp estarán disponibles próximamente.',
      },
      { status: 400 },
    );
  }

  if (!email) {
    return NextResponse.json(
      { error: 'validation_error', message: 'El campo email es requerido para el canal email.' },
      { status: 400 },
    );
  }

  try {
    const workspace = await getOrCreateWorkspace();
    const current = await repo.listEmailSubscriptions(workspace.id);
    if (current.length >= MAX_SUBSCRIPTIONS && !current.some((s) => s.recipientId === email)) {
      return NextResponse.json({ error: 'limit_reached' }, { status: 409 });
    }

    const row = await repo.createSubscription(workspace.id, 'email', email, events, label);
    const confirmation = row.active ? 'not_needed' : await requestConfirmation(row, workspace.name);
    return NextResponse.json(
      { subscription: toEmailSubscription(row), confirmation },
      { status: 201, headers: NO_STORE },
    );
  } catch (err) {
    const unauth = workspaceAuthResponse(err);
    if (unauth) return unauth;
    console.error('[api/notifications/subscriptions] POST error', err);
    return NextResponse.json({ error: 'internal_error' }, { status: 500 });
  }
}
