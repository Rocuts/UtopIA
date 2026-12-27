// ─── WS4 — Shared helpers for /api/accounting/adjustments/* ─────────────────
//
// Schemas Zod locales + helpers de respuesta específicos de este submódulo.
// No tocar otros _shared.ts del proyecto.

import { NextResponse } from 'next/server';
import { z } from 'zod';

import { AdjustmentsError, ADJ_ERR } from '@/lib/accounting/adjustments/types';
import { workspaceAuthResponse } from '@/lib/auth/workspace-auth-response';
import { idsOutsideWorkspace } from '@/lib/accounting/ownership';
import { DoubleEntryError } from '@/lib/accounting/types';

// ---------------------------------------------------------------------------
// Error → HTTP
// ---------------------------------------------------------------------------

export function statusForAdjErr(code: string): number {
  switch (code) {
    case ADJ_ERR.PERIOD_NOT_FOUND:
      return 404;
    case ADJ_ERR.PERIOD_NOT_OPEN:
      return 422;
    case ADJ_ERR.ALREADY_APPLIED:
      return 409;
    case ADJ_ERR.CONFIG_MISSING:
      return 422;
    case ADJ_ERR.INVALID_INPUT:
      return 400;
    case ADJ_ERR.ENGINE_DISABLED:
      return 503;
    default:
      return 500;
  }
}

/** Las cuentas PUC que llegan en el cuerpo deben ser del workspace (400 si no). */
export async function assertAccountsOwned(
  workspaceId: string,
  ids: ReadonlyArray<string | undefined>,
): Promise<void> {
  const foreign = await idsOutsideWorkspace('account', workspaceId, ids);
  if (foreign.length > 0) {
    throw new AdjustmentsError(
      ADJ_ERR.INVALID_INPUT,
      'Alguna de las cuentas indicadas no existe en este workspace.',
    );
  }
}

export function errorResponse(err: unknown) {
  const unauth = workspaceAuthResponse(err);
  if (unauth) return unauth;
  if (err instanceof AdjustmentsError) {
    return NextResponse.json(
      { error: err.code, message: err.message, details: err.details ?? null },
      { status: statusForAdjErr(err.code), headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (err instanceof DoubleEntryError) {
    return NextResponse.json(
      { error: err.code, message: err.message, details: err.details ?? null },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (code === '23505') {
      return NextResponse.json(
        { error: 'unique_violation', message: 'Registro duplicado' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    if (code === '23503') {
      return NextResponse.json(
        { error: 'fk_violation', message: 'Referencia inválida' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  }
  console.error('[adjustments]', err);
  return NextResponse.json(
    { error: 'internal_error', message: 'Error interno' },
    { status: 500, headers: { 'Cache-Control': 'no-store' } },
  );
}

export function badRequestZod(error: z.ZodError) {
  return NextResponse.json(
    {
      error: 'invalid_body',
      issues: error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    },
    { status: 400, headers: { 'Cache-Control': 'no-store' } },
  );
}

export function ok<T>(data: T, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export function disabled503() {
  return NextResponse.json(
    {
      error: ADJ_ERR.ENGINE_DISABLED,
      message:
        'NIIF Auto-Adjustments no está habilitado. Agrega UTOPIA_ENABLE_AUTO_ADJUSTMENTS=true al entorno.',
    },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  );
}

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

export const periodIdSchema = z.object({
  periodId: z.string().uuid('periodId debe ser un UUID válido'),
});

export const previewBodySchema = z.object({
  periodId: z.string().uuid(),
  /** Fecha del asiento. ISO-8601. Opcional — default: último día del período. */
  entryDate: z.string().datetime({ offset: true }).optional(),
});

export const runBodySchema = z.object({
  periodId: z.string().uuid(),
  entryDate: z.string().datetime({ offset: true }).optional(),
  /** Si true, crea y postea el asiento; si false (default), solo preview. */
  post: z.boolean().optional().default(false),
});

// ── Fixed Assets ──────────────────────────────────────────────────────────

// En zod 4 `.partial()` conserva los `.default()`: un PATCH que no menciona un
// campo lo recibiría con su valor por defecto y lo sobrescribiría en la base.
// Por eso cada esquema `*Fields` va SIN defaults, la edición deriva de él y los
// valores por defecto se añaden sólo en el esquema de creación.

const fixedAssetFields = z.object({
  code: z.string().min(1).max(32),
  name: z.string().min(1),
  category: z.string().min(1).max(32),
  assetAccountId: z.string().uuid(),
  depreciationAccountId: z.string().uuid(),
  expenseAccountId: z.string().uuid(),
  acquisitionDate: z.string().datetime({ offset: true }),
  acquisitionCost: z.string().regex(/^\d+(\.\d{1,2})?$/, 'NUMERIC string requerido'),
  salvageValue: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  usefulLifeMonths: z.number().int().min(1).max(1200),
  // Sólo línea recta está implementada (auditoría contab-nomina-14): aceptar
  // 'accelerated' / 'units_of_production' hacía que el calculador aplicara
  // línea recta rotulada 'straight_line' sin aviso.
  depreciationMethod: z
    .enum(['straight_line'], {
      message: 'Sólo se admite depreciación en línea recta (straight_line).',
    })
    .optional(),
  notes: z.string().optional().nullable(),
});

export const fixedAssetCreateSchema = fixedAssetFields.extend({
  salvageValue: fixedAssetFields.shape.salvageValue.default('0'),
  depreciationMethod: fixedAssetFields.shape.depreciationMethod.default('straight_line'),
});

export const fixedAssetUpdateSchema = fixedAssetFields.partial().extend({
  active: z.boolean().optional(),
  disposedAt: z.string().datetime({ offset: true }).optional().nullable(),
});

// ── Deferred Assets ───────────────────────────────────────────────────────

const deferredAssetFields = z.object({
  description: z.string().min(1),
  category: z.string().min(1).max(32).optional(),
  assetAccountId: z.string().uuid(),
  expenseAccountId: z.string().uuid(),
  totalAmount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  amortizationStart: z.string().datetime({ offset: true }),
  amortizationEnd: z.string().datetime({ offset: true }),
});

export const deferredAssetCreateSchema = deferredAssetFields.extend({
  category: deferredAssetFields.shape.category.default('other'),
});

export const deferredAssetUpdateSchema = deferredAssetFields
  .partial()
  .extend({ active: z.boolean().optional() });

// ── Provisions Config ─────────────────────────────────────────────────────

const provisionsConfigFields = z.object({
  provisionType: z.string().min(1).max(32),
  rate: z.string().regex(/^\d+(\.\d{1,6})?$/),
  baseAccountCodes: z.array(z.string()).optional(),
  expenseAccountId: z.string().uuid(),
  liabilityAccountId: z.string().uuid(),
  cadence: z.enum(['monthly', 'annual']).optional(),
  active: z.boolean().optional(),
});

export const provisionsConfigCreateSchema = provisionsConfigFields.extend({
  baseAccountCodes: provisionsConfigFields.shape.baseAccountCodes.default([]),
  cadence: provisionsConfigFields.shape.cadence.default('monthly'),
  active: provisionsConfigFields.shape.active.default(true),
});

export const provisionsConfigUpdateSchema = provisionsConfigFields.partial();
