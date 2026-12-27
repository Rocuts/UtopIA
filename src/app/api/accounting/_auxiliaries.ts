// Piezas comunes de /api/accounting/third-parties y /api/accounting/cost-centers.

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { AuxiliaryError, type ListOptions } from '@/lib/accounting/auxiliaries/service';
import { getOrCreateWorkspace } from '@/lib/db/workspace';
import { listAuxiliariesQuerySchema } from '@/lib/validation/accounting-schemas';
import { badRequestZod, errorResponse } from './_shared';

const STATUS: Partial<Record<AuxiliaryError['code'], number>> = {
  not_found: 404,
  duplicate: 409,
  has_movements: 409,
};

/** Empresa y errores (la sesión la exige cada ruta). `error` es un código que la pantalla traduce. */
export async function withWorkspace(run: (workspaceId: string) => Promise<NextResponse>): Promise<NextResponse> {
  try {
    const ws = await getOrCreateWorkspace();
    return await run(ws.id);
  } catch (err) {
    if (err instanceof z.ZodError) return badRequestZod(err);
    if (err instanceof SyntaxError) {
      return NextResponse.json({ error: 'invalid_json' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    if (err instanceof AuxiliaryError) {
      return NextResponse.json(
        { error: err.code },
        { status: STATUS[err.code] ?? 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return errorResponse(err);
  }
}

export function listOptions(req: NextRequest): ListOptions {
  const q = listAuxiliariesQuerySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return { search: q.search, limit: q.limit, includeInactive: q.status === 'all' };
}

export const uuidParam = z.string().uuid();
