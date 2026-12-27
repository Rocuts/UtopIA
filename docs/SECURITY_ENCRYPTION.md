# Encryption-at-Rest (pgcrypto)

Helper: `src/lib/security/encryption.ts`. Used together with Drizzle ORM
to encrypt sensitive Colombian PII / financial columns at rest.

## Why

Ley 1581 (Habeas Data) + Proyecto 274/2025C + Circular SIC 2025
(CONPES 4144) require encryption-at-rest for "datos sensibles" and
"datos financieros" of natural persons and Colombian taxpayers.

## One-time setup

1. Enable `pgcrypto` on Neon:
   ```sql
   CREATE EXTENSION IF NOT EXISTS pgcrypto;
   ```
2. Generate the master key locally and store in Vercel:
   ```bash
   node -e "console.log(crypto.randomBytes(32).toString('base64'))"
   ```
   Add as `DB_ENCRYPTION_KEY` for Production / Preview / Development.
3. (Optional, for equality search) generate a second key:
   ```bash
   node -e "console.log(crypto.randomBytes(32).toString('base64'))"
   ```
   Add as `DB_HMAC_KEY`. Used by `encryptedLookupValue()`.

Both keys MUST live in Vercel env (NOT in Postgres, NOT committed).

## Candidate columns (Ola 1)

These are the candidates flagged for column-level encryption. Schema is
**not** modified yet — the column rename + bytea migration is a job for
Ola 1 (per-tenant rollout) so that the team can plan an HMAC surrogate
column for each search-by-equality requirement.

| Table              | Column              | Reason                                    | Needs HMAC lookup? |
|--------------------|---------------------|-------------------------------------------|--------------------|
| `workspaces`       | `nit`               | Identificador tributario empresarial      | Yes                |
| `workspaces`       | `legal_name`        | Razon social (sensitive when paired)      | No                 |
| `erp_credentials`  | `api_key`           | Credenciales ERP (Siigo / Alegra)         | No                 |
| `erp_credentials`  | `api_secret`        | Idem                                      | No                 |
| `erp_credentials`  | `tenant_id`         | Identificador de tenant ERP               | No                 |
| `pyme_*` (futuro)  | `cuenta_bancaria`   | Cuenta de ahorros/corriente colombiana    | Yes (parcial)      |
| `pyme_*` (futuro)  | `ruc_proveedor`     | RUT proveedor                             | Yes                |
| `pyme_*` (futuro)  | `salario_empleado`  | PII economica trabajador                  | No                 |
| `reports`          | `payload` JSONB     | Solo si contiene PII tokenizada en claro  | No (revisar)       |

## Migration pattern (per column)

Each encrypted column uses the suffix `_encrypted` (bytea) plus an
optional `_lookup` HMAC surrogate. Example for `workspaces.nit`:

```sql
ALTER TABLE workspaces ADD COLUMN nit_encrypted bytea;
ALTER TABLE workspaces ADD COLUMN nit_lookup bytea;

UPDATE workspaces
   SET nit_encrypted = pgp_sym_encrypt(nit, current_setting('app.enc_key')),
       nit_lookup    = hmac(nit, current_setting('app.hmac_key'), 'sha256')
 WHERE nit IS NOT NULL;

ALTER TABLE workspaces DROP COLUMN nit;
CREATE INDEX idx_workspaces_nit_lookup ON workspaces (nit_lookup);
```

(`current_setting` requires a session-level GUC. In Drizzle migrations
prefer reading the key from env in a tiny script — see
`scripts/db-migrate.ts`.)

## Querying

```ts
import { encryptColumn, decryptColumn, encryptedLookupValue } from '@/lib/security/encryption';
import { db } from '@/lib/db/client';
import { workspaces } from '@/lib/db/schema';
import { sql } from 'drizzle-orm';

// INSERT
await db.insert(workspaces).values({
  id: workspaceId,
  nitEncrypted: encryptColumn(rawNit),
  nitLookup: encryptedLookupValue(rawNit),  // sha256 hmac
});

// SELECT (decrypt server-side)
const rows = await db.execute(sql`
  SELECT id,
         ${decryptColumn(workspaces.nitEncrypted)} AS nit
    FROM ${workspaces}
   WHERE nit_lookup = ${encryptedLookupValue(rawNit)}
`);
```

## Rotation

1. Add `DB_ENCRYPTION_KEY_NEXT` to Vercel.
2. Run a background job: read with the old key, re-write with the next
   key. Update one row at a time, idempotent.
3. Promote `DB_ENCRYPTION_KEY_NEXT` -> `DB_ENCRYPTION_KEY`. Drop old.

## Limitations

- **No equality on ciphertext.** Use HMAC surrogate columns for WHERE clauses.
- **No range queries.** If you need ordering or BETWEEN, store the value in
  a separate (non-encrypted) coarse-grained column (e.g. `created_year`).
- **Indexes useless on ciphertext.** Index the HMAC surrogate.
- **Not a substitute for row-level security.** Combine with workspace-scoped
  filters in every query (`WHERE workspace_id = $1`).

## Vault (AES-256-GCM, en Node)

`src/lib/security/vault.ts` cifra en Node, antes de llegar a Postgres, para que
el texto en claro no aparezca en registros de consultas, pgBouncer ni Neon. Es
un mecanismo distinto del helper pgcrypto de `src/lib/security/encryption.ts`.

| Columna (`text`) | Contenido | Contexto autenticado en v2 |
|---|---|---|
| `erp_credentials.encrypted_secret` | JSON con apiKey, apiToken, password, accessToken, refreshToken y clientSecret | workspace + proveedor |
| `api_webhook_endpoints.secret_encrypted` | Secreto `whsec_` | workspace + id |
| `api_trial_balances.raw_rows_encrypted` | Filas remitidas por el cliente | workspace + id |

Los campos no secretos de las credenciales ERP (baseUrl, companyId, tenantId,
databaseName, username, webhookSecret) siguen en `erp_credentials.metadata`.

### Formatos

```
v1:gcm:<iv>:<tag>:<ct>
v2:xwing-a256gcm:<kid>:<encap>:<iv>:<tag>:<ct>
```

Todos los segmentos van en base64url sin relleno; `iv` mide 12 bytes y `tag` 16.

- **v1** cifra con `UTOPIA_VAULT_KEY`. Es lo que se escribe si no hay
  `UTOPIA_VAULT_PQ_SEED`, y se descifra siempre.
- **v2** usa una clave por registro derivada de X-Wing (ML-KEM-768 + X25519) y de
  `UTOPIA_VAULT_KEY`, y ata el sobre a su fila. Ocupa unos 1,5 KB más. Diseño,
  activación y límites: [security/CRIPTOGRAFIA_POSCUANTICA.md](security/CRIPTOGRAFIA_POSCUANTICA.md).

### Uso en código

- Construya el contexto SIEMPRE con `src/lib/security/vault-context.ts`, con los
  valores de la propia fila, tanto al cifrar como al descifrar.
- Para leer datos guardados use `tryDecryptWithRotation`: acepta las claves
  anteriores durante una rotación. `decryptSecret` sólo admite las vigentes.
- Una columna nueva cifrada se añade a `VAULT_COLUMNS`
  (`src/lib/security/vault-reencrypt.ts`) o quedará fuera de las rotaciones.

### Claves

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"  # UTOPIA_VAULT_KEY
npx tsx scripts/generate-pqc-keys.ts                                          # UTOPIA_VAULT_PQ_SEED
```

Configúrelas en Vercel con un valor distinto por entorno (Production, Preview,
Development).

### Rotación de `UTOPIA_VAULT_KEY`

Vale igual con filas v1 y v2.

1. Genere la clave nueva. Copie la actual a `UTOPIA_VAULT_KEY_PREV` y ponga la
   nueva en `UTOPIA_VAULT_KEY`.
2. Redespliegue. Los lectores aceptan ambas.
3. Reescriba las tres tablas:
   ```bash
   npx dotenv -e .env.local -- tsx scripts/reencrypt-vault.ts --dry-run
   npx dotenv -e .env.local -- tsx scripts/reencrypt-vault.ts
   ```
4. Repita la orden hasta `reescritas=0` y `pendientes=0` en las tres tablas.
   Sólo entonces retire `UTOPIA_VAULT_KEY_PREV` y redespliegue.

> `npm run db:encrypt-erp -- --rotate` cubre **únicamente** `erp_credentials`.
> Retirar `UTOPIA_VAULT_KEY_PREV` después de ejecutar sólo ese comando dejaría
> ilegibles los secretos de webhook y los balances del API.

El script trabaja por filas, verifica el sobre nuevo descifrándolo antes de
escribir y no pisa filas que la aplicación haya cambiado entretanto. Puede
interrumpirse y repetirse.

### Tradeoffs vs pgcrypto

- Vault (Node-side): no plaintext in any DB log; no equality queries on
  encrypted columns (intentional — secrets shouldn't be queried).
- pgcrypto: plaintext travels in SQL parameters (visible in query logs);
  supports HMAC-surrogate equality lookups; useful for PII that needs WHERE
  clauses (NIT, email).

Use the vault for credentials, secrets, tokens, refresh tokens. Use pgcrypto
for queryable PII columns.
