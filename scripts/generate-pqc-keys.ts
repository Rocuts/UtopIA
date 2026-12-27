// ─── CLI: semillas del vault (X-Wing) y de la firma de informes ──────────────────────────────────────────
//
//   npx tsx scripts/generate-pqc-keys.ts                 genera semillas nuevas
//   npx dotenv -e .env.local -- tsx scripts/generate-pqc-keys.ts --kid
//                                                        kid de las configuradas
//
// No escribe archivos ni toca la base. Las semillas salen por stdout UNA vez:
// guárdelas en el gestor de secretos y no las deje en el historial de la terminal.

import { randomBytes } from 'node:crypto';

import { deriveKeyPair, XWING } from '@/lib/security/pqc/hybrid-kem';
import {
  encodePublicKey,
  generateSigningSeed,
  getPublishedKeys,
  keyPairFromSeed,
} from '@/lib/security/pqc/hybrid-signature';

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
  const keys = getPublishedKeys();
  if (keys.length === 0) console.log('Firma de informes: sin claves configuradas');
  for (const key of keys) console.log(`Firma de informes: kid ${key.kid} (${key.status})`);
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

  const signingSeed = generateSigningSeed();
  const { publicKey } = keyPairFromSeed(signingSeed);
  console.log(`\n# Firma de informes (Ed25519 + ML-DSA-65) — kid ${publicKey.kid}. Sólo producción.`);
  console.log(`UTOPIA_SIGNING_SEED=${signingSeed}`);
  console.log('# Clave pública (no es secreta). Al retirar esta semilla, añádala a');
  console.log('# UTOPIA_SIGNING_PUBLIC_KEYS_PREV para seguir verificando lo ya firmado:');
  console.log(`# ${encodePublicKey(publicKey)}`);
}

if (process.argv.includes('--kid')) showConfiguredKids();
else generate();
