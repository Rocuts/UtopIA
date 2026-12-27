import 'server-only';
// ---------------------------------------------------------------------------
// Terceros y centros de costo de una empresa.
//
// Son los auxiliares que exigen algunas cuentas (`requiresThirdParty`,
// `requiresCostCenter`). No se borran: se desactivan, porque los asientos los
// citan. Con movimientos, el documento o el código ya no cambia.
// ---------------------------------------------------------------------------

import { and, asc, eq, ilike, inArray, or, type SQL } from 'drizzle-orm';

import { getDb } from '@/lib/db/client';
import {
  costCenters,
  journalLines,
  thirdParties,
  type CostCenterRow,
  type ThirdPartyRow,
} from '@/lib/db/schema';
import { normalizeCostCenterCode, normalizeIdentity, type IdentityIssue, type IdType } from './identity';

export type AuxiliaryErrorCode =
  | IdentityIssue
  | 'code_format'
  | 'duplicate'
  | 'has_movements'
  | 'not_found';

export class AuxiliaryError extends Error {
  constructor(public readonly code: AuxiliaryErrorCode) {
    super(code);
    this.name = 'AuxiliaryError';
  }
}

export interface ListOptions {
  search?: string;
  includeInactive?: boolean;
  limit?: number;
}

export interface Listed<T> {
  rows: T[];
  /** Hay más registros que los devueltos. */
  truncated: boolean;
}

const DEFAULT_LIMIT = 200;

const like = (s: string) => s.replace(/[\\%_]/g, (ch) => `\\${ch}`);

function page<T>(rows: T[], limit: number): Listed<T> {
  return { rows: rows.slice(0, limit), truncated: rows.length > limit };
}

/** SQLSTATE 23505, directo o envuelto por Drizzle en `cause`. */
function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null;
  return e?.code === '23505' || e?.cause?.code === '23505';
}

async function hasMovements(workspaceId: string, match: SQL): Promise<boolean> {
  const rows = await getDb()
    .select({ id: journalLines.id })
    .from(journalLines)
    .where(and(eq(journalLines.workspaceId, workspaceId), match))
    .limit(1);
  return rows.length > 0;
}

// ─── Terceros ───────────────────────────────────────────────────────────────

export interface ThirdPartyInput {
  identificationType: IdType;
  identification: string;
  legalName: string;
  isCustomer: boolean;
  isSupplier: boolean;
  isEmployee: boolean;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
}

export async function listThirdParties(
  workspaceId: string,
  { search, includeInactive = false, limit = DEFAULT_LIMIT }: ListOptions = {},
): Promise<Listed<ThirdPartyRow>> {
  const conds: SQL[] = [eq(thirdParties.workspaceId, workspaceId)];
  if (!includeInactive) conds.push(eq(thirdParties.active, true));
  const text = search?.trim();
  if (text) {
    // «900.123.456-8» busca por el número sin puntos ni dígito de verificación.
    const id = text.replace(/[\s.,]/g, '').replace(/-\d$/, '');
    const byName = ilike(thirdParties.legalName, `%${like(text)}%`);
    conds.push(id ? or(byName, ilike(thirdParties.identification, `${like(id)}%`))! : byName);
  }
  const rows = await getDb()
    .select()
    .from(thirdParties)
    .where(and(...conds))
    .orderBy(asc(thirdParties.legalName), asc(thirdParties.id))
    .limit(limit + 1);
  return page(rows, limit);
}

export async function createThirdParty(workspaceId: string, input: ThirdPartyInput): Promise<ThirdPartyRow> {
  const id = normalizeIdentity(input.identificationType, input.identification);
  if (!id.ok) throw new AuxiliaryError(id.issue);
  const [row] = await getDb()
    .insert(thirdParties)
    .values({
      ...input,
      workspaceId,
      identification: id.identification,
      verificationDigit: id.verificationDigit,
    })
    .onConflictDoNothing()
    .returning();
  if (!row) throw new AuxiliaryError('duplicate');
  return row;
}

export async function updateThirdParty(
  workspaceId: string,
  id: string,
  patch: Partial<ThirdPartyInput> & { active?: boolean },
): Promise<ThirdPartyRow> {
  const own = and(eq(thirdParties.workspaceId, workspaceId), eq(thirdParties.id, id));
  const [current] = await getDb().select().from(thirdParties).where(own).limit(1);
  if (!current) throw new AuxiliaryError('not_found');

  const { identificationType, identification, ...rest } = patch;
  const values: Partial<ThirdPartyRow> = { ...rest };
  if (identificationType !== undefined || identification !== undefined) {
    const type = identificationType ?? (current.identificationType as IdType);
    const next = normalizeIdentity(type, identification ?? current.identification);
    if (!next.ok) throw new AuxiliaryError(next.issue);
    if (type !== current.identificationType || next.identification !== current.identification) {
      if (await hasMovements(workspaceId, eq(journalLines.thirdPartyId, id))) {
        throw new AuxiliaryError('has_movements');
      }
      values.identificationType = type;
      values.identification = next.identification;
      values.verificationDigit = next.verificationDigit;
    }
  }
  if (Object.keys(values).length === 0) return current;
  try {
    const [row] = await getDb().update(thirdParties).set(values).where(own).returning();
    return row;
  } catch (err) {
    if (isUniqueViolation(err)) throw new AuxiliaryError('duplicate');
    throw err;
  }
}

// ─── Centros de costo ───────────────────────────────────────────────────────

export interface CostCenterInput {
  code: string;
  name: string;
}

export async function listCostCenters(
  workspaceId: string,
  { search, includeInactive = false, limit = DEFAULT_LIMIT }: ListOptions = {},
): Promise<Listed<CostCenterRow>> {
  const conds: SQL[] = [eq(costCenters.workspaceId, workspaceId)];
  if (!includeInactive) conds.push(eq(costCenters.active, true));
  const text = search?.trim();
  if (text) {
    conds.push(or(ilike(costCenters.code, `${like(text)}%`), ilike(costCenters.name, `%${like(text)}%`))!);
  }
  const rows = await getDb()
    .select()
    .from(costCenters)
    .where(and(...conds))
    .orderBy(asc(costCenters.code))
    .limit(limit + 1);
  return page(rows, limit);
}

export async function createCostCenter(workspaceId: string, input: CostCenterInput): Promise<CostCenterRow> {
  const code = normalizeCostCenterCode(input.code);
  if (!code) throw new AuxiliaryError('code_format');
  const [row] = await getDb()
    .insert(costCenters)
    .values({ workspaceId, code, name: input.name })
    .onConflictDoNothing()
    .returning();
  if (!row) throw new AuxiliaryError('duplicate');
  return row;
}

export async function updateCostCenter(
  workspaceId: string,
  id: string,
  patch: Partial<CostCenterInput> & { active?: boolean },
): Promise<CostCenterRow> {
  const own = and(eq(costCenters.workspaceId, workspaceId), eq(costCenters.id, id));
  const [current] = await getDb().select().from(costCenters).where(own).limit(1);
  if (!current) throw new AuxiliaryError('not_found');

  const { code: rawCode, ...rest } = patch;
  const values: Partial<CostCenterRow> = { ...rest };
  if (rawCode !== undefined) {
    const code = normalizeCostCenterCode(rawCode);
    if (!code) throw new AuxiliaryError('code_format');
    if (code !== current.code) {
      if (await hasMovements(workspaceId, eq(journalLines.costCenterId, id))) {
        throw new AuxiliaryError('has_movements');
      }
      values.code = code;
    }
  }
  if (Object.keys(values).length === 0) return current;
  try {
    const [row] = await getDb().update(costCenters).set(values).where(own).returning();
    return row;
  } catch (err) {
    if (isUniqueViolation(err)) throw new AuxiliaryError('duplicate');
    throw err;
  }
}

// ─── Enlace desde un archivo ────────────────────────────────────────────────

const plainDocument = (s: string) => s.replace(/[\s.,]/g, '').replace(/-\d$/, '').toUpperCase();
const plainCode = (s: string) => s.trim().toUpperCase();

/**
 * Busca de una vez los terceros y centros de costo que cita un archivo. Un
 * documento que comparten dos terceros (NIT y cédula) no se adivina: `null`.
 */
export async function resolveAuxiliaries(
  workspaceId: string,
  documents: ReadonlyArray<string | null | undefined>,
  codes: ReadonlyArray<string | null | undefined>,
): Promise<{
  thirdParty: (document: string | null | undefined) => string | null;
  costCenter: (code: string | null | undefined) => string | null;
}> {
  const docs = [...new Set(documents.filter((d): d is string => Boolean(d)).map(plainDocument))];
  const ccs = [...new Set(codes.filter((c): c is string => Boolean(c)).map(plainCode))];
  const [parties, centers] = await Promise.all([
    docs.length === 0
      ? []
      : getDb()
          .select({ id: thirdParties.id, key: thirdParties.identification })
          .from(thirdParties)
          .where(and(eq(thirdParties.workspaceId, workspaceId), inArray(thirdParties.identification, docs))),
    ccs.length === 0
      ? []
      : getDb()
          .select({ id: costCenters.id, key: costCenters.code })
          .from(costCenters)
          .where(and(eq(costCenters.workspaceId, workspaceId), inArray(costCenters.code, ccs))),
  ]);
  const index = (rows: Array<{ id: string; key: string }>) => {
    const map = new Map<string, string | null>();
    for (const r of rows) map.set(r.key, map.has(r.key) ? null : r.id);
    return map;
  };
  const byDocument = index(parties);
  const byCode = index(centers);
  return {
    thirdParty: (d) => (d ? (byDocument.get(plainDocument(d)) ?? null) : null),
    costCenter: (c) => (c ? (byCode.get(plainCode(c)) ?? null) : null),
  };
}
