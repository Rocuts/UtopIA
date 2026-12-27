// ─── CLI: reescribir los sobres del vault con las claves vigentes ───────────
//
// Cubre las tres columnas cifradas: erp_credentials.encrypted_secret,
// api_webhook_endpoints.secret_encrypted y api_trial_balances.raw_rows_encrypted.
//
//   npx dotenv -e .env.local -- tsx scripts/reencrypt-vault.ts --dry-run
//   npx dotenv -e .env.local -- tsx scripts/reencrypt-vault.ts
//   npx dotenv -e .env.local -- tsx scripts/reencrypt-vault.ts --table api_trial_balances
//
// Usos: activar v2 (UTOPIA_VAULT_PQ_SEED), rotar UTOPIA_VAULT_KEY o la semilla
// (con la anterior en *_PREV) y retirar v2 (semilla sólo en *_PREV).
// Idempotente: repetir hasta `pendientes=0` antes de borrar las *_PREV.
// Nunca imprime secretos ni sobres.
//
// Salida: 0 todo vigente o reescrito · 1 filas que requieren atención.

import { Pool } from 'pg';

import { vaultWriteFormat } from '@/lib/security/vault';
import { reencryptColumn, VAULT_COLUMNS } from '@/lib/security/vault-reencrypt';

const DRY_RUN = process.argv.includes('--dry-run');

function selectedColumns() {
  const i = process.argv.indexOf('--table');
  if (i === -1) return VAULT_COLUMNS;
  const chosen = VAULT_COLUMNS.filter((c) => c.table === process.argv[i + 1]);
  if (chosen.length === 0) {
    throw new Error(`--table debe ser una de: ${VAULT_COLUMNS.map((c) => c.table).join(', ')}`);
  }
  return chosen;
}

async function main(): Promise<number> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL no está configurada.');
  const columns = selectedColumns();
  // Falla aquí, antes de leer nada, si la semilla está mal formada.
  console.log(
    `[reencrypt-vault] destino=${vaultWriteFormat()}${DRY_RUN ? ' (simulación, sin escrituras)' : ''}`,
  );

  const pool = new Pool({ connectionString: url, max: 1 });
  let attention = 0;
  try {
    for (const column of columns) {
      const r = await reencryptColumn(pool, column, {
        dryRun: DRY_RUN,
        onRow: (event) => console.log(JSON.stringify(event)),
      });
      const pending = r.notEncrypted + r.changedMeanwhile + r.failed;
      attention += pending;
      console.log(
        `[reencrypt-vault] ${r.table}: filas=${r.scanned} vigentes=${r.upToDate} ` +
          `${DRY_RUN ? 'por_reescribir' : 'reescritas'}=${r.reencrypted} sin_cifrar=${r.notEncrypted} ` +
          `cambiadas_entretanto=${r.changedMeanwhile} fallidas=${r.failed} pendientes=${
            pending + (DRY_RUN ? r.reencrypted : 0)
          }`,
      );
    }
  } finally {
    await pool.end();
  }
  return attention > 0 ? 1 : 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    console.error('[reencrypt-vault]', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
