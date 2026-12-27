// ─── CLI: semilla X-Wing del vault ──────────────────────────────────────────
//
//   npx tsx scripts/generate-pqc-keys.ts                 genera una semilla nueva
//   npx dotenv -e .env.local -- tsx scripts/generate-pqc-keys.ts --kid
//                                                        kid de las configuradas
//
// No escribe archivos ni toca la base. La semilla sale por stdout UNA vez:
// guárdela en el gestor de secretos y no la deje en el historial de la terminal.

import { randomBytes } from 'node:crypto';

import { deriveKeyPair, XWING } from '@/lib/security/pqc/hybrid-kem';

function showConfiguredKids(): void {
  for (const name of ['UTOPIA_VAULT_PQ_SEED', 'UTOPIA_VAULT_PQ_SEED_PREV']) {
    const raw = process.env[name];
    if (!raw) {
      console.log(`${name}: sin configurar`);
      continue;
    }
    const seed = Buffer.from(raw.trim(), 'base64');
    console.log(
      `${name}: ${seed.length === XWING.seedBytes ? `kid ${deriveKeyPair(seed).kid}` : 'mal formada'}`,
    );
  }
}

function generate(): void {
  const seed = randomBytes(XWING.seedBytes);
  const { kid } = deriveKeyPair(seed);
  console.log(`# Vault v2 (ML-KEM-768 + X25519) — kid ${kid}`);
  console.log('# Haga copia de seguridad ANTES de activarla: sin ella los sobres v2 no se recuperan.');
  console.log('# Un valor distinto por entorno. Debe ser distinta de UTOPIA_VAULT_KEY.');
  console.log(`UTOPIA_VAULT_PQ_SEED=${seed.toString('base64')}`);
  console.log('# Al rotar, el valor anterior pasa a UTOPIA_VAULT_PQ_SEED_PREV hasta');
  console.log('# que scripts/reencrypt-vault.ts termine con pendientes=0.');
}

if (process.argv.includes('--kid')) showConfiguredKids();
else generate();
