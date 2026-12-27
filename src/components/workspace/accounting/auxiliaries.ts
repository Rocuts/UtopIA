/**
 * Terceros y centros de costo en el navegador: tipos, llamadas y mensajes.
 * El servidor responde con un código (`error`); aquí se traduce.
 */

import type { IdType } from '@/lib/accounting/auxiliaries/identity';
import type { AuxiliaryErrorCode } from '@/lib/accounting/auxiliaries/service';

export interface ThirdParty {
  id: string;
  identificationType: IdType;
  identification: string;
  verificationDigit: string | null;
  legalName: string;
  isCustomer: boolean;
  isSupplier: boolean;
  isEmployee: boolean;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  active: boolean;
}

export interface CostCenter {
  id: string;
  code: string;
  name: string;
  active: boolean;
}

export type AuxiliaryListing<T> = { rows: T[]; truncated: boolean };

export interface AuxiliaryQuery {
  search?: string;
  includeInactive?: boolean;
  limit?: number;
  signal?: AbortSignal;
}

async function list<T>(path: string, key: string, q: AuxiliaryQuery): Promise<AuxiliaryListing<T>> {
  const params = new URLSearchParams();
  if (q.search) params.set('search', q.search);
  if (q.includeInactive) params.set('status', 'all');
  if (q.limit) params.set('limit', String(q.limit));
  const res = await fetch(`/api/accounting/${path}?${params.toString()}`, { signal: q.signal });
  if (!res.ok) throw new Error(`${path}_failed`);
  const json = (await res.json()) as Record<string, unknown>;
  return { rows: json[key] as T[], truncated: json.truncated === true };
}

export const listThirdParties = (q: AuxiliaryQuery = {}) => list<ThirdParty>('third-parties', 'thirdParties', q);
export const listCostCenters = (q: AuxiliaryQuery = {}) => list<CostCenter>('cost-centers', 'costCenters', q);

/** Error con el mensaje ya traducido por `auxiliaryMessage`. */
export class SaveError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

async function save<T>(path: string, key: string, id: string | null, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/accounting/${path}${id ? `/${id}` : ''}`, {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new SaveError('offline');
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new SaveError(typeof json.error === 'string' ? json.error : 'unknown');
  return json[key] as T;
}

export type ThirdPartyBody = Omit<ThirdParty, 'id' | 'verificationDigit' | 'active'>;

export const saveThirdParty = (id: string | null, body: Partial<ThirdPartyBody & { active: boolean }>) =>
  save<ThirdParty>('third-parties', 'thirdParty', id, body);
export const saveCostCenter = (id: string | null, body: Partial<Omit<CostCenter, 'id'>>) =>
  save<CostCenter>('cost-centers', 'costCenter', id, body);

const MESSAGES: Record<AuxiliaryErrorCode | 'offline', { es: string; en: string }> = {
  id_required: { es: 'Escriba el número de documento.', en: 'Enter the ID number.' },
  id_format: {
    es: 'Ese número no corresponde al tipo de documento elegido.',
    en: 'That number does not match the chosen document type.',
  },
  nit_format: {
    es: 'El NIT tiene entre 5 y 10 dígitos. El de verificación va después de un guion: 800197268-4.',
    en: 'A NIT has 5 to 10 digits. The check digit goes after a hyphen: 800197268-4.',
  },
  nit_includes_dv: {
    es: 'El último dígito parece el de verificación. Sepárelo con un guion: 800197268-4.',
    en: 'The last digit looks like the check digit. Separate it with a hyphen: 800197268-4.',
  },
  nit_dv_mismatch: {
    es: 'El dígito de verificación no corresponde a ese NIT. Revise el número en el RUT.',
    en: 'The check digit does not match that NIT. Check the number on the RUT.',
  },
  code_format: {
    es: 'El código admite letras, números, punto y guion, hasta 16 caracteres.',
    en: 'The code takes letters, numbers, dots and hyphens, up to 16 characters.',
  },
  duplicate: {
    es: 'Ya existe uno con ese número o código. Si no lo ve en la lista, está inactivo.',
    en: 'One with that number or code already exists. If it is not in the list, it is inactive.',
  },
  has_movements: {
    es: 'Ya tiene asientos registrados: el documento o el código no se puede cambiar. Cree uno nuevo y desactive este.',
    en: 'It already has journal entries: the ID or code cannot change. Create a new one and deactivate this one.',
  },
  not_found: { es: 'Ya no existe. Recargue la página.', en: 'It no longer exists. Reload the page.' },
  offline: {
    es: 'Sin conexión con el servidor. Vuelva a intentar.',
    en: 'No connection to the server. Try again.',
  },
};

export function auxiliaryMessage(code: string, language: 'es' | 'en'): string {
  const known = MESSAGES[code as keyof typeof MESSAGES];
  if (known) return known[language];
  return language === 'es'
    ? 'No se pudo guardar. Revise los datos y vuelva a intentar.'
    : 'It could not be saved. Check the data and try again.';
}
