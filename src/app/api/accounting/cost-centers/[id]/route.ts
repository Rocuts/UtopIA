// PATCH /api/accounting/cost-centers/[id] — corrige o desactiva un centro de costo.
// No hay DELETE: los asientos lo citan.

import type { NextRequest } from 'next/server';

import { updateCostCenter } from '@/lib/accounting/auxiliaries/service';
import { requireAuthSession } from '@/lib/auth/require-session';
import { updateCostCenterBodySchema } from '@/lib/validation/accounting-schemas';
import { uuidParam, withWorkspace } from '../../_auxiliaries';
import { ok } from '../../_shared';

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;
  return withWorkspace(async (workspaceId) => {
    const id = uuidParam.parse((await ctx.params).id);
    const patch = updateCostCenterBodySchema.parse(await req.json());
    return ok({ costCenter: await updateCostCenter(workspaceId, id, patch) });
  });
}
