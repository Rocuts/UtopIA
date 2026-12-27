// ---------------------------------------------------------------------------
// Identificación de terceros y código de centro de costo.
//
// Sin acceso a datos: la usan el servidor (que decide) y el formulario (que
// avisa antes de enviar). Un NIT se guarda sin puntos ni guion y con su dígito
// de verificación aparte, calculado; si la persona lo escribió, debe coincidir.
// ---------------------------------------------------------------------------

import { computeNITCheckDigit } from '@/lib/validation/nit-validator';

/** Tipos de documento de la DIAN que puede tener un tercero. `code` es el de la DIAN. */
export const ID_TYPES = [
  { value: 'NIT', code: '31', es: 'NIT', en: 'NIT (Colombian tax ID)' },
  { value: 'CC', code: '13', es: 'Cédula de ciudadanía', en: 'Colombian citizen ID' },
  { value: 'CE', code: '22', es: 'Cédula de extranjería', en: 'Foreign resident ID' },
  { value: 'TI', code: '12', es: 'Tarjeta de identidad', en: 'Minor ID card' },
  { value: 'PPT', code: '48', es: 'Permiso por Protección Temporal (PPT)', en: 'Temporary protection permit (PPT)' },
  { value: 'PEP', code: '47', es: 'Permiso Especial de Permanencia (PEP)', en: 'Special stay permit (PEP)' },
  { value: 'PA', code: '41', es: 'Pasaporte', en: 'Passport' },
  { value: 'NITEXT', code: '50', es: 'NIT de otro país', en: 'Tax ID from another country' },
] as const;

export type IdType = (typeof ID_TYPES)[number]['value'];

export type IdentityIssue =
  | 'id_required'
  | 'id_format'
  | 'nit_format'
  | 'nit_includes_dv'
  | 'nit_dv_mismatch';

export type IdentityResult =
  | { ok: true; identification: string; verificationDigit: string | null }
  | { ok: false; issue: IdentityIssue };

const fail = (issue: IdentityIssue): IdentityResult => ({ ok: false, issue });

/** Documentos que son sólo números. */
const NUMERIC: ReadonlySet<IdType> = new Set(['CC', 'TI']);

export function normalizeIdentity(type: IdType, raw: string): IdentityResult {
  const text = raw.trim().replace(/[\s.,]/g, '').toUpperCase();
  if (!text) return fail('id_required');

  if (type === 'NIT') {
    const m = /^(\d{5,10})(?:-(\d))?$/.exec(text);
    if (!m) return fail('nit_format');
    const [, body, given] = m;
    // Las cédulas de diez dígitos empiezan por 1; las sociedades usan nueve
    // dígitos que empiezan por 8 o 9. Diez dígitos con ese comienzo son un NIT
    // con el dígito de verificación pegado: guardarlo así sería otro NIT.
    if (body.length === 10 && /^[89]/.test(body)) return fail('nit_includes_dv');
    const dv = String(computeNITCheckDigit(body));
    if (given !== undefined && given !== dv) return fail('nit_dv_mismatch');
    return { ok: true, identification: body, verificationDigit: dv };
  }

  const format = NUMERIC.has(type) ? /^\d{3,10}$/ : /^[A-Z0-9-]{3,20}$/;
  if (!format.test(text)) return fail('id_format');
  return { ok: true, identification: text, verificationDigit: null };
}

/** «900123456-8», como se lee en un RUT o una factura. */
export function displayIdentity(p: { identification: string; verificationDigit: string | null }): string {
  return p.verificationDigit ? `${p.identification}-${p.verificationDigit}` : p.identification;
}

/** Código en mayúsculas (letras, números, punto o guion; hasta 16) o `null` si no sirve. */
export function normalizeCostCenterCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9.-]{0,15}$/.test(code) ? code : null;
}
