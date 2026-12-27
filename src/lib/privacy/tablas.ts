import 'server-only';
import { getTableName, inArray, sql, type SQL } from 'drizzle-orm';

import { getDb } from '@/lib/db/client';
import { CATALOGO, type EntradaCatalogo } from './catalogo';

/** Condición «pertenece a alguna de estas empresas» para una tabla del catálogo. */
export function filtroEmpresas(e: EntradaCatalogo, ids: string[]): SQL {
  if (e.pertenencia.via === 'directa') return inArray(e.pertenencia.workspaceId, ids);
  const { fk, padre } = e.pertenencia;
  return inArray(
    fk,
    getDb().select({ id: padre.id }).from(padre).where(inArray(padre.workspaceId, ids)),
  );
}

/**
 * Entradas cuya tabla existe en ESTA base. Algunas tablas del esquema se
 * crearon por fuera de las migraciones (p. ej. erp_account_mapping), así que una
 * base construida sólo con ellas no las tiene. Una tabla ausente no guarda
 * datos; cualquier otro fallo de lectura sí debe interrumpir la operación.
 */
export async function catalogoPresente(
  db: Pick<ReturnType<typeof getDb>, 'execute'> = getDb(),
): Promise<EntradaCatalogo[]> {
  const r = await db.execute<{ tabla: string }>(
    sql`select tablename as tabla from pg_catalog.pg_tables where schemaname = any(current_schemas(false))`,
  );
  const existentes = new Set(r.rows.map((f) => f.tabla));
  return CATALOGO.filter((e) => existentes.has(getTableName(e.tabla)));
}
