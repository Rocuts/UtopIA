/**
 * Contexto autenticado (AAD) de cada columna cifrada con el vault.
 *
 * Quien cifra, quien descifra y los scripts de rotación construyen el contexto
 * AQUÍ: si divergen, los sobres v2 de esa tabla dejan de descifrar. Cambiar uno
 * de estos valores exige volver a cifrar las filas existentes.
 *
 * Los UUID van en minúsculas, como los devuelve Postgres.
 */

import type { VaultContext } from './pqc/envelope-v2';

/** `erp_credentials`: el id no existe antes del upsert; (workspace, proveedor) es único. */
export function erpCredentialContext(row: {
  workspaceId: string;
  provider: string;
}): VaultContext {
  return {
    table: 'erp_credentials',
    workspaceId: row.workspaceId.toLowerCase(),
    record: row.provider,
  };
}

export function webhookEndpointContext(row: { id: string; workspaceId: string }): VaultContext {
  return {
    table: 'api_webhook_endpoints',
    workspaceId: row.workspaceId.toLowerCase(),
    record: row.id.toLowerCase(),
  };
}

export function trialBalanceContext(row: { id: string; workspaceId: string }): VaultContext {
  return {
    table: 'api_trial_balances',
    workspaceId: row.workspaceId.toLowerCase(),
    record: row.id.toLowerCase(),
  };
}
