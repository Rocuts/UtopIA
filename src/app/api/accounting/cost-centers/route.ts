// ---------------------------------------------------------------------------
// /api/accounting/cost-centers — centros de costo de la empresa.
// GET  ?search= (código o nombre) &status=all &limit=   → { costCenters, truncated }
// POST { code, name }                                   → 201 { costCenter }
// ---------------------------------------------------------------------------

import type { NextRequest } from 'next/server';

import { createCostCenter, listCostCenters } from '@/lib/accounting/auxiliaries/service';
import { requireAuthSession } from '@/lib/auth/require-session';
import { createCostCenterBodySchema } from '@/lib/validation/accounting-schemas';
import { listOptions, withWorkspace } from '../_auxiliaries';
import { ok } from '../_shared';

export async function GET(req: NextRequest) {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;
  return withWorkspace(async (workspaceId) => {
    const { rows, truncated } = await listCostCenters(workspaceId, listOptions(req));
    return ok({ costCenters: rows, truncated });
  });
}

export async function POST(req: NextRequest) {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;
  return withWorkspace(async (workspaceId) => {
    const body = createCostCenterBodySchema.parse(await req.json());
    return ok({ costCenter: await createCostCenter(workspaceId, body) }, 201);
  });
}
