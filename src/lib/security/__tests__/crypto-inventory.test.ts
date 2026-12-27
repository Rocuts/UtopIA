// El inventario criptográfico no puede quedarse atrás del código.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { CRYPTO_INVENTORY } from '../crypto-inventory';

const ROOT = path.resolve(__dirname, '../../../..');

/** Importar `crypto`/`@noble`, WebCrypto o cifrado en SQL. */
const USES_CRYPTO = [
  /(?:from|import|require\(|import\()\s*['"](?:node:)?crypto['"]/,
  /['"]@noble\//,
  /\bcrypto\s*\.\s*(?:webcrypto\s*\.\s*)?subtle\b/,
  /\bpgp_(?:sym|pub)_(?:en|de)crypt\b/,
];
const usesCrypto = (source: string) => USES_CRYPTO.some((p) => p.test(source));

/** Pruebas y código que genera `next build` (src/app/.well-known/workflow, en .gitignore). */
const IGNORED_DIRS = new Set(['__tests__', 'workflow']);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return IGNORED_DIRS.has(entry.name) ? [] : sourceFiles(full);
    return /\.(?:[cm]?[jt]s|[jt]sx)$/.test(entry.name) ? [full] : [];
  });
}

/** El propio inventario nombra los algoritmos sin usarlos. */
const SELF = 'src/lib/security/crypto-inventory.ts';

const inventoried = new Set(CRYPTO_INVENTORY.flatMap((a) => a.files));

describe('inventario criptográfico', () => {
  it.each([
    `import { createHash } from 'crypto';`,
    `import * as c from "node:crypto";`,
    `const c = require('crypto')`,
    `const { sign } = await import('node:crypto');`,
    `import { sha256 } from '@noble/hashes/sha2.js';`,
    `await crypto.subtle.digest('SHA-256', b)`,
    `await globalThis.crypto.subtle.sign(a, k, d)`,
  ])('el detector reconoce %s', (source) => expect(usesCrypto(source)).toBe(true));

  it('el detector no confunde texto con uso', () => {
    expect(usesCrypto(`import { x } from './crypto-inventory'; // crypto`)).toBe(false);
  });

  it('todo archivo de src que usa criptografía está inventariado', () => {
    const missing = sourceFiles(path.join(ROOT, 'src'))
      .filter((file) => usesCrypto(readFileSync(file, 'utf8')))
      .map((file) => path.relative(ROOT, file).split(path.sep).join('/'))
      .filter((file) => file !== SELF && !inventoried.has(file));
    expect(
      missing,
      'Añada estos archivos a CRYPTO_INVENTORY (src/lib/security/crypto-inventory.ts) con su uso y algoritmo',
    ).toEqual([]);
  });

  it('no inventaría archivos que ya no existen', () => {
    expect([...inventoried].filter((f) => !existsSync(path.join(ROOT, f)))).toEqual([]);
  });

  it('identificadores únicos y acción en cada entrada', () => {
    expect(new Set(CRYPTO_INVENTORY.map((a) => a.id)).size).toBe(CRYPTO_INVENTORY.length);
    for (const asset of CRYPTO_INVENTORY) {
      expect(asset.files.length, asset.id).toBeGreaterThan(0);
      expect(asset.action, asset.id).not.toBe('');
    }
  });

  it('«capturar ahora, descifrar después» sólo aplica a confidencialidad', () => {
    for (const asset of CRYPTO_INVENTORY.filter((a) => a.harvestNowDecryptLater)) {
      expect(asset.purpose, asset.id).toBe('confidencialidad');
    }
  });
});
