import { describe, expect, it } from 'vitest';
import { displayIdentity, normalizeCostCenterCode, normalizeIdentity } from '../identity';

describe('documento de un tercero', () => {
  it('guarda el NIT sin puntos y con su dígito de verificación', () => {
    const expected = { ok: true, identification: '800197268', verificationDigit: '4' };
    expect(normalizeIdentity('NIT', '800.197.268-4')).toEqual(expected);
    expect(normalizeIdentity('NIT', ' 800197268 ')).toEqual(expected);
    expect(displayIdentity({ identification: '800197268', verificationDigit: '4' })).toBe('800197268-4');
  });

  it('rechaza un dígito que no corresponde o pegado al número', () => {
    expect(normalizeIdentity('NIT', '800197268-5')).toEqual({ ok: false, issue: 'nit_dv_mismatch' });
    expect(normalizeIdentity('NIT', '8001972684')).toEqual({ ok: false, issue: 'nit_includes_dv' });
  });

  it('admite el NIT de una persona con cédula de diez dígitos', () => {
    expect(normalizeIdentity('NIT', '1020304050').ok).toBe(true);
  });

  it('distingue documentos numéricos y alfanuméricos', () => {
    expect(normalizeIdentity('CC', '1.020.304.050')).toEqual({
      ok: true,
      identification: '1020304050',
      verificationDigit: null,
    });
    expect(normalizeIdentity('CC', 'AB123')).toEqual({ ok: false, issue: 'id_format' });
    expect(normalizeIdentity('PA', 'ab 12345')).toMatchObject({ ok: true, identification: 'AB12345' });
    expect(normalizeIdentity('CC', '  ')).toEqual({ ok: false, issue: 'id_required' });
  });
});

it('código de centro de costo', () => {
  expect(normalizeCostCenterCode(' adm-01 ')).toBe('ADM-01');
  expect(normalizeCostCenterCode('con espacio')).toBeNull();
  expect(normalizeCostCenterCode('')).toBeNull();
  expect(normalizeCostCenterCode('A'.repeat(17))).toBeNull();
});
