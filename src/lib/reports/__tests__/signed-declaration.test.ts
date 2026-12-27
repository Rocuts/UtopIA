import { describe, expect, it } from 'vitest';
import { keyPairFromSeed } from '@/lib/security/pqc/hybrid-signature';
import {
  REPORT_DECLARATION_FORMAT,
  checkSignedDeclaration,
  decodeVerificationCode,
  parseSignedDeclaration,
  publishablePeriod,
  signDeclaration,
  verificationCode,
  type ReportDeclaration,
} from '../signed-declaration';

const seed = (n: number) => Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 7 + n) % 256)).toString('base64');
const A = keyPairFromSeed(seed(1));
const B = keyPairFromSeed(seed(2));

const DECLARATION: ReportDeclaration = {
  format: REPORT_DECLARATION_FORMAT,
  reportId: '00000000-0000-4000-8000-0000000000ab',
  reportHash: 'ab'.repeat(32),
  contractVersion: 'informe-niif-2026-09-24.4',
  period: '2025',
  issuedAt: '2026-12-27T12:00:00.000Z',
  status: 'sellado',
};

describe('declaración firmada', () => {
  const signed = signDeclaration(DECLARATION, A);

  it('verifica con su clave y sobrevive a un viaje JSON con las claves en otro orden', () => {
    expect(checkSignedDeclaration(signed, [B.publicKey, A.publicKey]).result).toBe('valid');
    const reordered = JSON.parse(
      JSON.stringify({
        signature: signed.signature,
        declaration: Object.fromEntries(Object.entries(DECLARATION).reverse()),
      }),
    );
    expect(checkSignedDeclaration(parseSignedDeclaration(reordered)!, [A.publicKey]).result).toBe('valid');
  });

  it.each([
    ['reportId', '00000000-0000-4000-8000-0000000000ac'],
    ['reportHash', 'ac'.repeat(32)],
    ['contractVersion', 'informe-niif-2026-09-24.5'],
    ['period', '2024'],
    ['period', null],
    ['issuedAt', '2026-12-27T12:00:00.001Z'],
    ['status', 'borrador'],
  ])('alterar %s (%s) invalida la firma', (field, value) => {
    const forged = parseSignedDeclaration({
      ...signed,
      declaration: { ...DECLARATION, [field]: value },
    });
    expect(forged).not.toBeNull();
    expect(checkSignedDeclaration(forged!, [A.publicKey]).result).toBe('invalid');
  });

  it('otro formato, un campo de más, uno de menos u otro algoritmo no se aceptan', () => {
    const withoutPeriod: Partial<ReportDeclaration> = { ...DECLARATION };
    delete withoutPeriod.period;
    for (const bad of [
      { ...signed, declaration: { ...DECLARATION, format: 'utopia.firma-informe.v2' } },
      { ...signed, declaration: { ...DECLARATION, nit: '900123456' } },
      { ...signed, declaration: withoutPeriod },
      { ...signed, nota: 'aprobado' },
      { ...signed, signature: { ...signed.signature, alg: 'Ed25519' } },
      { declaration: DECLARATION, signature: { alg: signed.signature.alg, kid: signed.signature.kid, ed25519: signed.signature.ed25519 } },
      null,
      'x',
    ]) {
      expect(parseSignedDeclaration(bad)).toBeNull();
    }
  });

  it('cambiar el kid no acepta la firma con otra clave: desconocida o inválida', () => {
    const withKid = (kid: string) => ({ ...signed, signature: { ...signed.signature, kid } });
    expect(checkSignedDeclaration(withKid('0'.repeat(32)), [A.publicKey]).result).toBe('unknown_key');
    expect(checkSignedDeclaration(withKid(B.publicKey.kid), [A.publicKey, B.publicKey]).result).toBe('invalid');
    expect(checkSignedDeclaration(signed, []).result).toBe('unknown_key');
  });

  it('sustituir una sola de las dos firmas por la de otra declaración la invalida', () => {
    const other = signDeclaration({ ...DECLARATION, status: 'borrador' }, A);
    for (const part of ['ed25519', 'mlDsa65'] as const) {
      const forged = { ...signed, signature: { ...signed.signature, [part]: other.signature[part] } };
      expect(checkSignedDeclaration(forged, [A.publicKey]).result).toBe('invalid');
    }
  });
});

describe('código de verificación', () => {
  it('ida y vuelta, incluido un id con ceros a la izquierda', () => {
    const code = verificationCode(DECLARATION.reportId, DECLARATION.reportHash);
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){7}$/);
    const expected = { reportId: DECLARATION.reportId, hashPrefix: DECLARATION.reportHash.slice(0, 18) };
    expect(decodeVerificationCode(code)).toEqual(expected);
    expect(decodeVerificationCode(` ${code.toLowerCase().replace(/-/g, ' ')}\n`)).toEqual(expected);
    expect(decodeVerificationCode(code.replace(/0/g, 'O').replace(/1/g, 'l'))).toEqual(expected);
  });

  it('rechaza longitudes y símbolos ajenos', () => {
    const code = verificationCode(DECLARATION.reportId, DECLARATION.reportHash);
    expect(decodeVerificationCode(code.slice(0, -1))).toBeNull();
    expect(decodeVerificationCode(`${code}0`)).toBeNull();
    expect(decodeVerificationCode(code.replace(/^./, 'U'))).toBeNull();
    expect(decodeVerificationCode('')).toBeNull();
    expect(decodeVerificationCode('0'.repeat(10_000))).toBeNull();
  });
});

describe('periodo publicable', () => {
  it.each([
    ['2025', '2025'],
    ['2025-12', '2025-12'],
    ['Año gravable 2025 vs 2024', '2025 / 2024'],
    ['2024-2025', '2024 / 2025'],
    ['T4 2025', 'T4 2025'],
    ['31/12/2025', '2025'],
    ['Empresa SAS NIT 900.202.512-8', null],
    ['NIT 900202512', null],
    ['', null],
    [undefined, null],
  ])('%s → %s', (input, expected) => {
    expect(publishablePeriod(input)).toBe(expected);
  });
});
