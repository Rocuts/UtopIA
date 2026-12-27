// PATCH /api/accounting/third-parties/[id] — corrige o desactiva un tercero.
// No hay DELETE: los asientos lo citan.

import type { NextRequest } from 'next/server';

import { updateThirdParty } from '@/lib/accounting/auxiliaries/service';
import { requireAuthSession } from '@/lib/auth/require-session';
import { updateThirdPartyBodySchema } from '@/lib/validation/accounting-schemas';
import { uuidParam, withWorkspace } from '../../_auxiliaries';
import { ok } from '../../_shared';

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;
  return withWorkspace(async (workspaceId) => {
    const id = uuidParam.parse((await ctx.params).id);
    const patch = updateThirdPartyBodySchema.parse(await req.json());
    return ok({ thirdParty: await updateThirdParty(workspaceId, id, patch) });
  });
}
