import 'server-only';
// ---------------------------------------------------------------------------
// Autorización por objeto para ids que llegan en el cuerpo de una solicitud.
//
// Una FK sólo garantiza que la fila existe, no que sea de esta empresa. Todo
// id de cuenta, tercero o centro de costo que elige el cliente se comprueba
// contra el workspace antes de guardarlo o de usarlo.
// ---------------------------------------------------------------------------

import { and, eq, inArray } from 'drizzle-orm';

import { getDb } from '@/lib/db/client';
import { chartOfAccounts, costCenters, thirdParties } from '@/lib/db/schema';

const TABLES = {
  account: chartOfAccounts,
  thirdParty: thirdParties,
  costCenter: costCenters,
} as const;

/** Lo mínimo que comparten la conexión y una transacción de Drizzle. */
type Reader = Pick<ReturnType<typeof getDb>, 'select'>;

/** Ids (sin nulos ni repetidos) que NO pertenecen al workspace. */
export async function idsOutsideWorkspace(
  kind: keyof typeof TABLES,
  workspaceId: string,
  ids: ReadonlyArray<string | null | undefined>,
  db: Reader = getDb(),
): Promise<string[]> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (unique.length === 0) return [];
  const table = TABLES[kind];
  const rows = await db
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.workspaceId, workspaceId), inArray(table.id, unique)));
  const owned = new Set(rows.map((r) => r.id));
  return unique.filter((id) => !owned.has(id));
}
