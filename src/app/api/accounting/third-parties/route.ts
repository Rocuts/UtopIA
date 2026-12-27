// ---------------------------------------------------------------------------
// /api/accounting/third-parties — terceros de la empresa.
// GET  ?search= (documento o nombre) &status=all &limit=   → { thirdParties, truncated }
// POST CreateThirdParty                                    → 201 { thirdParty }
// ---------------------------------------------------------------------------

import type { NextRequest } from 'next/server';

import { createThirdParty, listThirdParties } from '@/lib/accounting/auxiliaries/service';
import { requireAuthSession } from '@/lib/auth/require-session';
import { createThirdPartyBodySchema } from '@/lib/validation/accounting-schemas';
import { listOptions, withWorkspace } from '../_auxiliaries';
import { ok } from '../_shared';

export async function GET(req: NextRequest) {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;
  return withWorkspace(async (workspaceId) => {
    const { rows, truncated } = await listThirdParties(workspaceId, listOptions(req));
    return ok({ thirdParties: rows, truncated });
  });
}

export async function POST(req: NextRequest) {
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;
  return withWorkspace(async (workspaceId) => {
    const body = createThirdPartyBodySchema.parse(await req.json());
    const thirdParty = await createThirdParty(workspaceId, {
      ...body,
      isCustomer: body.isCustomer ?? false,
      isSupplier: body.isSupplier ?? false,
      isEmployee: body.isEmployee ?? false,
      email: body.email ?? null,
      phone: body.phone ?? null,
      address: body.address ?? null,
      city: body.city ?? null,
    });
    return ok({ thirdParty }, 201);
  });
}
