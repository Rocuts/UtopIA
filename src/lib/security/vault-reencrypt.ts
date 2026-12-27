/**
 * Reescritura de los sobres guardados con las claves y el formato vigentes.
 *
 * Sirve para activar v2, rotar cualquiera de las dos claves y retirar v2
 * (semilla sólo en `_PREV`): el destino es siempre lo que `encryptSecret`
 * escribiría hoy. Lo ya vigente no se toca, así que puede repetirse.
 *
 * Lo consumen `scripts/reencrypt-vault.ts` y `scripts/encrypt-erp-credentials.ts`.
 */

import {
  decryptSecret,
  encryptSecret,
  isEncryptedEnvelope,
  tryDecryptWithRotation,
  vaultWriteFormat,
  type VaultContext,
  type VaultFormat,
} from './vault';
import {
  erpCredentialContext,
  trialBalanceContext,
  webhookEndpointContext,
} from './vault-context';

export type ReencryptPlan =
  | { action: 'up_to_date' }
  | { action: 'not_encrypted' }
  | { action: 'reencrypt'; envelope: string; from: VaultFormat; to: VaultFormat };

/**
 * Decide qué hacer con un valor guardado. El sobre nuevo se descifra con las
 * claves vigentes y se compara con el original ANTES de devolverlo. Lanza si el
 * valor no descifra con ninguna clave disponible.
 */
export function planReencryption(stored: string, context: VaultContext): ReencryptPlan {
  if (!isEncryptedEnvelope(stored)) return { action: 'not_encrypted' };
  const { plaintext, keyVersion, format } = tryDecryptWithRotation(stored, context);
  const to = vaultWriteFormat();
  if (format === to && keyVersion === 'current') return { action: 'up_to_date' };

  const envelope = encryptSecret(plaintext, context);
  if (decryptSecret(envelope, context) !== plaintext) {
    throw new Error('[vault] verification failed: the new envelope does not match the original');
  }
  return { action: 'reencrypt', envelope, from: format, to };
}

interface VaultRow {
  id: string;
  workspace_id: string;
  record: string;
  envelope: string;
}

export interface VaultColumn {
  table: string;
  column: string;
  /** Columna que identifica la fila en el contexto. */
  recordColumn: 'id' | 'provider';
  context: (row: VaultRow) => VaultContext;
}

/** Todas las columnas cifradas con el vault. */
export const VAULT_COLUMNS: readonly VaultColumn[] = [
  {
    table: 'erp_credentials',
    column: 'encrypted_secret',
    recordColumn: 'provider',
    context: (r) => erpCredentialContext({ workspaceId: r.workspace_id, provider: r.record }),
  },
  {
    table: 'api_webhook_endpoints',
    column: 'secret_encrypted',
    recordColumn: 'id',
    context: (r) => webhookEndpointContext({ id: r.record, workspaceId: r.workspace_id }),
  },
  {
    table: 'api_trial_balances',
    column: 'raw_rows_encrypted',
    recordColumn: 'id',
    context: (r) => trialBalanceContext({ id: r.record, workspaceId: r.workspace_id }),
  },
];

/** Lo mínimo de `pg.Pool` que se necesita. */
export interface Queryable {
  query(
    sql: string,
    params: unknown[],
  ): Promise<{ rows: unknown[]; rowCount: number | null }>;
}

export interface ReencryptReport {
  table: string;
  scanned: number;
  reencrypted: number;
  upToDate: number;
  /** Sin sobre: `db:encrypt-erp` los envuelve; aquí no se tocan. */
  notEncrypted: number;
  /** La aplicación cambió la fila entre la lectura y la escritura. */
  changedMeanwhile: number;
  failed: number;
}

export type ReencryptRowEvent = {
  table: string;
  id: string;
  action:
    | 'reencrypted'
    | 'would_reencrypt'
    | 'not_encrypted'
    | 'changed_meanwhile'
    | 'failed';
  from?: VaultFormat;
  to?: VaultFormat;
  error?: string;
};

/**
 * Recorre una columna por lotes ordenados por id. Cada fila es una sentencia
 * independiente: un fallo no revierte las demás y una interrupción se reanuda
 * repitiendo la orden. El `UPDATE` exige que el sobre siga siendo el leído, de
 * modo que nunca pisa una credencial guardada a la vez por la aplicación.
 */
export async function reencryptColumn(
  db: Queryable,
  target: VaultColumn,
  opts: { dryRun: boolean; batchSize?: number; onRow?: (event: ReencryptRowEvent) => void },
): Promise<ReencryptReport> {
  const { table, column, recordColumn } = target;
  const batchSize = opts.batchSize ?? 25;
  const report: ReencryptReport = {
    table,
    scanned: 0,
    reencrypted: 0,
    upToDate: 0,
    notEncrypted: 0,
    changedMeanwhile: 0,
    failed: 0,
  };
  const emit = (event: Omit<ReencryptRowEvent, 'table'>) => opts.onRow?.({ table, ...event });

  let after: string | null = null;
  for (;;) {
    // Identificadores fijos de VAULT_COLUMNS: ningún dato externo entra en el SQL.
    const page = await db.query(
      `SELECT id, workspace_id, ${recordColumn} AS record, ${column} AS envelope
         FROM ${table}
        WHERE $1::uuid IS NULL OR id > $1::uuid
        ORDER BY id
        LIMIT $2`,
      [after, batchSize],
    );
    const rows = page.rows as VaultRow[];
    if (rows.length === 0) return report;

    for (const row of rows) {
      after = row.id;
      report.scanned++;
      try {
        const plan = planReencryption(row.envelope, target.context(row));
        if (plan.action === 'up_to_date') {
          report.upToDate++;
          continue;
        }
        if (plan.action === 'not_encrypted') {
          report.notEncrypted++;
          emit({ id: row.id, action: 'not_encrypted' });
          continue;
        }
        const { from, to } = plan;
        if (opts.dryRun) {
          report.reencrypted++;
          emit({ id: row.id, action: 'would_reencrypt', from, to });
          continue;
        }
        const written = await db.query(
          `UPDATE ${table} SET ${column} = $1 WHERE id = $2 AND ${column} = $3`,
          [plan.envelope, row.id, row.envelope],
        );
        if (written.rowCount === 1) {
          report.reencrypted++;
          emit({ id: row.id, action: 'reencrypted', from, to });
        } else {
          report.changedMeanwhile++;
          emit({ id: row.id, action: 'changed_meanwhile' });
        }
      } catch (err) {
        report.failed++;
        emit({
          id: row.id,
          action: 'failed',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }
}
