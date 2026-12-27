// Vault v2: X-Wing + AES-256-GCM con clave por registro, contexto autenticado,
// selección por kid y convivencia con v1.

import { createHmac, createDecipheriv, randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { decapsulate, deriveKeyPair } from '../pqc/hybrid-kem';
import { encodeAad } from '../pqc/envelope-v2';
import {
  decryptSecret,
  encryptSecret,
  isEncryptedEnvelope,
  tryDecryptWithRotation,
  vaultWriteFormat,
  type VaultContext,
} from '../vault';

const VARS = [
  'UTOPIA_VAULT_KEY',
  'UTOPIA_VAULT_KEY_PREV',
  'UTOPIA_VAULT_PQ_SEED',
  'UTOPIA_VAULT_PQ_SEED_PREV',
] as const;
const saved: Record<string, string | undefined> = {};
const fresh = () => randomBytes(32).toString('base64');

const CTX: VaultContext = {
  table: 'api_webhook_endpoints',
  workspaceId: '11111111-1111-4111-8111-111111111111',
  record: '22222222-2222-4222-8222-222222222222',
};

beforeEach(() => {
  for (const v of VARS) {
    saved[v] = process.env[v];
    delete process.env[v];
  }
  process.env.UTOPIA_VAULT_KEY = fresh();
  process.env.UTOPIA_VAULT_PQ_SEED = fresh();
});

afterEach(() => {
  for (const v of VARS) {
    if (saved[v] === undefined) delete process.env[v];
    else process.env[v] = saved[v];
  }
});

/** Cambia un bit del segmento sin salir de base64url canónico. */
function flipBit(envelope: string, segment: number): string {
  const parts = envelope.split(':');
  const raw = Buffer.from(parts[segment], 'base64url');
  raw[0] ^= 1;
  parts[segment] = raw.toString('base64url');
  return parts.join(':');
}

describe('escritura', () => {
  it('sin semilla escribe v1, con o sin contexto', () => {
    delete process.env.UTOPIA_VAULT_PQ_SEED;
    expect(vaultWriteFormat()).toBe('v1');
    for (const env of [encryptSecret('x'), encryptSecret('x', CTX)]) {
      expect(env).toMatch(/^v1:gcm:/);
      expect(env.split(':')).toHaveLength(5);
      expect(decryptSecret(env, CTX)).toBe('x');
      expect(decryptSecret(env)).toBe('x');
    }
  });

  it('una semilla vacía equivale a no tenerla', () => {
    process.env.UTOPIA_VAULT_PQ_SEED = '';
    expect(encryptSecret('x')).toMatch(/^v1:gcm:/);
  });

  it('con semilla escribe el sobre v2 documentado', () => {
    const env = encryptSecret('señor pérez', CTX);
    const parts = env.split(':');
    const { kid } = deriveKeyPair(Buffer.from(process.env.UTOPIA_VAULT_PQ_SEED!, 'base64'));
    expect(vaultWriteFormat()).toBe('v2');
    expect(parts).toHaveLength(7);
    expect(parts.slice(0, 3)).toEqual(['v2', 'xwing-a256gcm', kid]);
    expect(Buffer.from(parts[3], 'base64url')).toHaveLength(1120);
    expect(Buffer.from(parts[4], 'base64url')).toHaveLength(12);
    expect(Buffer.from(parts[5], 'base64url')).toHaveLength(16);
    expect(isEncryptedEnvelope(env)).toBe(true);
    expect(decryptSecret(env, CTX)).toBe('señor pérez');
  });

  it.each(['', 'a', JSON.stringify({ filas: 'x'.repeat(300_000) })])(
    'ida y vuelta sin contexto (%#)',
    (plaintext) => {
      expect(decryptSecret(encryptSecret(plaintext))).toBe(plaintext);
    },
  );

  it('cada registro usa encapsulación, IV y clave propios', () => {
    const a = encryptSecret('igual', CTX).split(':');
    const b = encryptSecret('igual', CTX).split(':');
    expect(a[3]).not.toBe(b[3]);
    expect(a[4]).not.toBe(b[4]);
    expect(a[6]).not.toBe(b[6]);
  });
});

describe('semilla mal configurada', () => {
  it.each([
    ['corta', randomBytes(16).toString('base64')],
    ['larga', randomBytes(33).toString('base64')],
    ['no es base64', 'esto no es base64 en absoluto, y es largo!!'],
    ['con basura', `${randomBytes(32).toString('base64')}\\n`],
    ['constante', Buffer.alloc(32).toString('base64')],
  ])('%s: falla al escribir y nombra la variable', (_caso, value) => {
    process.env.UTOPIA_VAULT_PQ_SEED = value;
    expect(() => encryptSecret('x')).toThrow(/UTOPIA_VAULT_PQ_SEED[^]*generate-pqc-keys/);
  });

  it('el error no repite el valor de la semilla', () => {
    const value = randomBytes(16).toString('base64');
    process.env.UTOPIA_VAULT_PQ_SEED = value;
    try {
      encryptSecret('x');
      expect.fail('debía lanzar');
    } catch (e) {
      expect((e as Error).message).not.toContain(value);
    }
  });

  it('rechaza reutilizar UTOPIA_VAULT_KEY como semilla', () => {
    process.env.UTOPIA_VAULT_PQ_SEED = process.env.UTOPIA_VAULT_KEY;
    expect(() => encryptSecret('x')).toThrow(/must differ/);
  });

  it('no impide descifrar v1', () => {
    delete process.env.UTOPIA_VAULT_PQ_SEED;
    const env = encryptSecret('legado');
    process.env.UTOPIA_VAULT_PQ_SEED = 'rota';
    expect(decryptSecret(env)).toBe('legado');
    expect(tryDecryptWithRotation(env, CTX)).toEqual({
      plaintext: 'legado',
      keyVersion: 'current',
      format: 'v1',
    });
  });
});

describe('contexto autenticado', () => {
  it.each([
    ['otra tabla', { ...CTX, table: 'api_trial_balances' }],
    ['otro espacio de trabajo', { ...CTX, workspaceId: '33333333-3333-4333-8333-333333333333' }],
    ['otro registro', { ...CTX, record: '33333333-3333-4333-8333-333333333333' }],
    ['sin contexto', undefined],
  ])('no descifra con %s', (_caso, ctx) => {
    const env = encryptSecret('secreto', CTX);
    expect(() => decryptSecret(env, ctx)).toThrow(/authentication failed/);
    expect(() => tryDecryptWithRotation(env, ctx)).toThrow(/authentication failed/);
  });

  it('un sobre escrito sin contexto no se acepta donde se exige uno', () => {
    expect(() => decryptSecret(encryptSecret('x'), CTX)).toThrow(/authentication failed/);
  });

  it('mover el límite entre campos cambia la codificación', () => {
    const enc = (table: string, workspaceId: string, record: string) =>
      encodeAad('kid', { table, workspaceId, record }).toString('hex');
    const variants = [
      enc('ab', 'c', 'd'),
      enc('a', 'bc', 'd'),
      enc('a', 'b', 'cd'),
      enc('', 'abc', 'd'),
      encodeAad('kid').toString('hex'),
      enc('', '', ''),
    ];
    expect(new Set(variants).size).toBe(variants.length);
  });
});

describe('manipulación', () => {
  it.each([
    ['encapsulación', 3],
    ['iv', 4],
    ['tag', 5],
    ['texto cifrado', 6],
  ])('un bit cambiado en %s', (_campo, segment) => {
    expect(() => decryptSecret(flipBit(encryptSecret('dato', CTX), segment), CTX)).toThrow(
      /authentication failed/,
    );
  });

  it('kid ajeno: no prueba claves, lo dice', () => {
    expect(() => decryptSecret(flipBit(encryptSecret('dato'), 2))).toThrow(/kid .* unknown/i);
  });

  it.each([
    ['tag truncado', 5, (s: string) => Buffer.from(s, 'base64url').subarray(0, 4).toString('base64url')],
    ['iv largo', 4, () => randomBytes(16).toString('base64url')],
    ['encapsulación corta', 3, () => randomBytes(32).toString('base64url')],
    ['relleno', 6, (s: string) => `${s}==`],
    ['base64 estándar', 6, () => '+/+/'],
  ])('rechaza %s antes de descifrar', (_caso, segment, change) => {
    const parts = encryptSecret('dato').split(':');
    parts[segment] = change(parts[segment]);
    expect(() => decryptSecret(parts.join(':'))).toThrow(/envelope: malformed/);
  });

  it('segmentos de más o de menos', () => {
    const env = encryptSecret('dato');
    expect(() => decryptSecret(`${env}:AA`)).toThrow(/malformed segments/);
    expect(() => decryptSecret(env.slice(0, env.lastIndexOf(':')))).toThrow(/malformed segments/);
  });

  it('v1 exige IV de 12 bytes y tag completo de 16', () => {
    delete process.env.UTOPIA_VAULT_PQ_SEED;
    const parts = encryptSecret('dato').split(':');
    const shortTag = [...parts];
    shortTag[3] = Buffer.from(parts[3], 'base64url').subarray(0, 4).toString('base64url');
    expect(() => decryptSecret(shortTag.join(':'))).toThrow(/malformed/);
  });
});

describe('las dos claves son necesarias', () => {
  it('la semilla sola no descifra', () => {
    const env = encryptSecret('dato');
    process.env.UTOPIA_VAULT_KEY = fresh();
    expect(() => tryDecryptWithRotation(env)).toThrow(/authentication failed/);
  });

  it('UTOPIA_VAULT_KEY sola no descifra', () => {
    const env = encryptSecret('dato');
    delete process.env.UTOPIA_VAULT_PQ_SEED;
    expect(() => tryDecryptWithRotation(env)).toThrow(/kid .* unknown/i);
  });

  it('DEK = HKDF-SHA-512(ss ‖ clave, etiqueta ‖ kid ‖ encap), reproducible con node:crypto', () => {
    const env = encryptSecret('interoperable', CTX);
    const [, , kid, encapB64, iv, tag, ct] = env.split(':');
    const encap = Buffer.from(encapB64, 'base64url');
    const ss = decapsulate(encap, Buffer.from(process.env.UTOPIA_VAULT_PQ_SEED!, 'base64'));
    const ikm = Buffer.concat([ss, Buffer.from(process.env.UTOPIA_VAULT_KEY!, 'base64')]);
    const prk = createHmac('sha512', Buffer.alloc(64)).update(ikm).digest();
    const dek = createHmac('sha512', prk)
      .update('utopia/vault/v2/xwing-a256gcm/dek')
      .update(Buffer.from(kid, 'base64url'))
      .update(encap)
      .update(Buffer.from([1]))
      .digest()
      .subarray(0, 32);
    const d = createDecipheriv('aes-256-gcm', dek, Buffer.from(iv, 'base64url'));
    d.setAAD(encodeAad(kid, CTX));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    expect(d.update(Buffer.from(ct, 'base64url'), undefined, 'utf8') + d.final('utf8')).toBe(
      'interoperable',
    );
  });
});

describe('rotación en v2', () => {
  it('semilla nueva: la anterior se elige por kid', () => {
    const env = encryptSecret('dato', CTX);
    process.env.UTOPIA_VAULT_PQ_SEED_PREV = process.env.UTOPIA_VAULT_PQ_SEED;
    process.env.UTOPIA_VAULT_PQ_SEED = fresh();
    expect(tryDecryptWithRotation(env, CTX)).toEqual({
      plaintext: 'dato',
      keyVersion: 'prev',
      format: 'v2',
    });
    // decryptSecret es estricto: sólo claves vigentes (sirve para verificar).
    expect(() => decryptSecret(env, CTX)).toThrow(/kid .* unknown/i);
    expect(decryptSecret(encryptSecret('dato', CTX), CTX)).toBe('dato');
  });

  it('clave simétrica nueva: cae a UTOPIA_VAULT_KEY_PREV', () => {
    const env = encryptSecret('dato', CTX);
    process.env.UTOPIA_VAULT_KEY_PREV = process.env.UTOPIA_VAULT_KEY;
    process.env.UTOPIA_VAULT_KEY = fresh();
    expect(tryDecryptWithRotation(env, CTX).keyVersion).toBe('prev');
    expect(() => decryptSecret(env, CTX)).toThrow(/authentication failed/);
  });

  it('ambas rotadas a la vez', () => {
    const env = encryptSecret('dato', CTX);
    process.env.UTOPIA_VAULT_KEY_PREV = process.env.UTOPIA_VAULT_KEY;
    process.env.UTOPIA_VAULT_KEY = fresh();
    process.env.UTOPIA_VAULT_PQ_SEED_PREV = process.env.UTOPIA_VAULT_PQ_SEED;
    process.env.UTOPIA_VAULT_PQ_SEED = fresh();
    expect(tryDecryptWithRotation(env, CTX)).toMatchObject({ plaintext: 'dato', keyVersion: 'prev' });
  });

  it('retirada: semilla sólo en PREV ⇒ lee v2 y escribe v1', () => {
    const env = encryptSecret('dato', CTX);
    process.env.UTOPIA_VAULT_PQ_SEED_PREV = process.env.UTOPIA_VAULT_PQ_SEED;
    delete process.env.UTOPIA_VAULT_PQ_SEED;
    expect(tryDecryptWithRotation(env, CTX).plaintext).toBe('dato');
    expect(encryptSecret('dato', CTX)).toMatch(/^v1:gcm:/);
  });

  it('una semilla anterior rota sólo molesta si hace falta', () => {
    const env = encryptSecret('dato');
    process.env.UTOPIA_VAULT_PQ_SEED_PREV = 'rota';
    expect(tryDecryptWithRotation(env).plaintext).toBe('dato');
    process.env.UTOPIA_VAULT_PQ_SEED = fresh();
    expect(() => tryDecryptWithRotation(env)).toThrow(/UTOPIA_VAULT_PQ_SEED_PREV/);
  });
});

describe('isEncryptedEnvelope', () => {
  it.each(['v2:xwing-a256gcm:a:b:c', 'v2:gcm:a:b:c:d:e', 'v3:xwing-a256gcm:a:b:c:d:e'])(
    'no reconoce %s',
    (value) => expect(isEncryptedEnvelope(value)).toBe(false),
  );
});
