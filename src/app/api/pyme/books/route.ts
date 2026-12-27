import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { workspaceAuthResponse } from '@/lib/auth/workspace-auth-response';
import { getOrCreateWorkspace } from '@/lib/db/workspace';
import * as repo from '@/lib/db/pyme';
import { createBookBodySchema } from '@/lib/validation/pyme-schemas';
import { HttpError } from '../_lib/ownership';
import { requireAuthSession } from '@/lib/auth/require-session';

// ---------------------------------------------------------------------------
// /api/pyme/books — coleccion de libros del workspace.
// ---------------------------------------------------------------------------
// POST: crea un libro nuevo.
// GET:  lista todos los libros del workspace activo.
//
// Ambas operaciones son rapidas (1 sola consulta a Postgres). No requieren
// `maxDuration` extendido — usamos el default (60s).
// ---------------------------------------------------------------------------

// JSON endpoints: 64KB es suficiente para cualquier payload legitimo
// (createBook tiene 2 campos chicos). Rechazamos abuso antes de parsear.
const MAX_JSON_BODY = 64 * 1024;

export async function POST(req: NextRequest) {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;

  try {
    const contentLength = req.headers.get('content-length');
    if (contentLength && Number(contentLength) > MAX_JSON_BODY) {
      return NextResponse.json(
        { ok: false, error: 'payload_too_large' },
        { status: 413 },
      );
    }

    const ws = await getOrCreateWorkspace();
    const json = await req.json();
    const body = createBookBodySchema.parse(json);

    const book = await repo.createBook({
      workspaceId: ws.id,
      name: body.name,
      currency: body.currency,
    });

    return NextResponse.json({ ok: true, book }, { status: 201 });
  } catch (err) {
    const unauth = workspaceAuthResponse(err);
    if (unauth) return unauth;
    return handleError(err, '[pyme/books][POST]');
  }
}

export async function GET() {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;

  try {
    const ws = await getOrCreateWorkspace();
    const books = await repo.listBooks(ws.id);
    return NextResponse.json({ ok: true, books });
  } catch (err) {
    const unauth = workspaceAuthResponse(err);
    if (unauth) return unauth;
    return handleError(err, '[pyme/books][GET]');
  }
}

function handleError(err: unknown, tag: string) {
  if (err instanceof z.ZodError) {
    return NextResponse.json(
      { ok: false, error: 'invalid_input', details: err.flatten() },
      { status: 400 },
    );
  }
  if (err instanceof HttpError) {
    return NextResponse.json(
      { ok: false, error: err.message },
      { status: err.status },
    );
  }
  console.error(tag, err);
  return NextResponse.json(
    { ok: false, error: 'internal_error' },
    { status: 500 },
  );
}
