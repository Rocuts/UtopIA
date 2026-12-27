// ---------------------------------------------------------------------------
// Catálogo de datos por empresa (workspace): qué se exporta y qué se suprime.
//
// TODA tabla del esquema debe estar aquí o en TABLAS_FUERA_DEL_CATALOGO; lo
// comprueba `__tests__/catalogo.test.ts`. Así una tabla nueva no queda fuera de
// la exportación ni de la supresión por olvido.
//
// 'suprimir': se borra al ejecutar la supresión.
// 'retener' : libros, soportes e informes con deber legal de conservación. La
//             supresión no los toca; se informa cuántos hay y por qué.
// ---------------------------------------------------------------------------

import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';

import * as s from '@/lib/db/schema';
import { privacyConsents, privacyRequests } from '@/lib/db/schema-privacy';

export const MOTIVO_CONTABLE =
  'Libros y papeles del comerciante: se conservan diez años desde el último asiento, documento o comprobante (Ley 962 de 2005, art. 28).';
export const MOTIVO_TRIBUTARIO =
  'Soporte tributario: se conserva hasta la firmeza de la declaración (E.T., art. 632; Ley 962 de 2005, art. 46) y, como papel del comerciante, diez años (Ley 962 de 2005, art. 28).';
export const MOTIVO_CONFIGURACION =
  'Parámetros con los que se calcularon los asientos conservados: sin ellos los libros no se pueden explicar.';

export type TablaCatalogo = PgTable & { id: PgColumn };

/** Cómo se llega a la empresa desde la tabla. */
type Pertenencia =
  | { via: 'directa'; workspaceId: PgColumn }
  | { via: 'padre'; fk: PgColumn; padre: TablaCatalogo & { workspaceId: PgColumn } };

export interface EntradaCatalogo {
  /** Clave en el JSON exportado. */
  clave: string;
  dato: string;
  tabla: TablaCatalogo;
  pertenencia: Pertenencia;
  accion: 'suprimir' | 'retener';
  /** Sólo en 'retener'. */
  motivo?: string;
  /** Fecha del documento, para calcular el plazo de conservación. */
  fecha?: PgColumn;
  /**
   * Columnas que se exportan. Lista blanca cuando la tabla guarda secretos o
   * datos internos; sin ella salen todas menos las internas (ver exportacion.ts).
   */
  soloColumnas?: string[];
  /** Motivo por el que la tabla no se exporta (dato técnico, sin interés). */
  noExportar?: string;
}

function directa(
  clave: string,
  dato: string,
  tabla: TablaCatalogo & { workspaceId: PgColumn },
  resto: Pick<EntradaCatalogo, 'accion'> &
    Partial<Pick<EntradaCatalogo, 'motivo' | 'fecha' | 'soloColumnas' | 'noExportar'>>,
): EntradaCatalogo {
  return { clave, dato, tabla, pertenencia: { via: 'directa', workspaceId: tabla.workspaceId }, ...resto };
}

function hija(
  clave: string,
  dato: string,
  tabla: TablaCatalogo,
  fk: PgColumn,
  padre: TablaCatalogo & { workspaceId: PgColumn },
  resto: Pick<EntradaCatalogo, 'accion'> &
    Partial<Pick<EntradaCatalogo, 'motivo' | 'fecha' | 'soloColumnas' | 'noExportar'>>,
): EntradaCatalogo {
  return { clave, dato, tabla, pertenencia: { via: 'padre', fk, padre }, ...resto };
}

const contable = { accion: 'retener', motivo: MOTIVO_CONTABLE } as const;
const tributario = { accion: 'retener', motivo: MOTIVO_TRIBUTARIO } as const;
const parametros = { accion: 'retener', motivo: MOTIVO_CONFIGURACION } as const;
const borrar = { accion: 'suprimir' } as const;

// El orden importa al borrar: las hijas van antes que su padre, para poder
// contar cada tabla en vez de perder el dato en un ON DELETE CASCADE.
export const CATALOGO: readonly EntradaCatalogo[] = [
  // ── Se suprimen ──────────────────────────────────────────────────────────
  directa('credencialesErp', 'Credenciales de ERP', s.erpCredentials, {
    ...borrar,
    soloColumnas: ['provider', 'label', 'createdAt', 'updatedAt'],
  }),
  directa('mapeoCuentasErp', 'Equivalencias de cuentas del ERP', s.erpAccountMapping, borrar),
  hija(
    'apiEntregasWebhook', 'Intentos de entrega de webhooks', s.apiWebhookAttempts,
    s.apiWebhookAttempts.messageId, s.apiWebhookMessages,
    { ...borrar, noExportar: 'Registro técnico de reintentos.' },
  ),
  directa('apiMensajesWebhook', 'Mensajes de webhooks', s.apiWebhookMessages, borrar),
  directa('apiWebhooks', 'Destinos de webhooks', s.apiWebhookEndpoints, {
    ...borrar,
    soloColumnas: ['description', 'events', 'status', 'createdAt', 'updatedAt'],
  }),
  directa('apiIdempotencia', 'Claves de idempotencia de la API', s.apiIdempotencyKeys, {
    ...borrar,
    noExportar: 'Registro técnico de reintentos de la API.',
  }),
  directa('apiRemisionesBalance', 'Balances remitidos por la API', s.apiTrialBalances, {
    ...borrar,
    soloColumnas: ['source', 'periodLabel', 'rowCount', 'status', 'summary', 'createdAt'],
  }),
  directa('apiLlaves', 'Llaves de la API', s.apiKeys, {
    ...borrar,
    soloColumnas: ['name', 'prefix', 'last4', 'scopes', 'expiresAt', 'revokedAt', 'lastUsedAt', 'createdAt'],
  }),
  hija(
    'reparacionAjustes', 'Ajustes de sesiones de reparación', s.repairAdjustments,
    s.repairAdjustments.sessionId, s.repairSessions, borrar,
  ),
  directa('reparacionSesiones', 'Sesiones de reparación y archivo pegado', s.repairSessions, borrar),
  directa('avisosEnviados', 'Historial de avisos', s.notificationLog, borrar),
  directa('suscripcionesAvisos', 'Destinatarios de avisos', s.notificationSubscriptions, {
    ...borrar,
    soloColumnas: ['channel', 'email', 'whatsappNumber', 'userAgent', 'label', 'events', 'active', 'createdAt', 'lastSeenAt'],
  }),
  directa('alertas', 'Alertas del Centinela', s.sentinelAlerts, borrar),
  directa('umbralesAlerta', 'Umbrales de alerta', s.alertThresholds, borrar),
  directa('simulacionesTributarias', 'Simulaciones de régimen', s.pymeTaxCalculations, borrar),
  directa(
    'documentosIndexados', 'Documentos indexados para búsqueda',
    s.ragChunks as unknown as TablaCatalogo & { workspaceId: PgColumn },
    borrar,
  ),
  directa(
    'actividad', 'Registro de actividad',
    s.systemActivityLog as unknown as TablaCatalogo & { workspaceId: PgColumn },
    borrar,
  ),
  directa('consumoModelos', 'Consumo de modelos de IA', s.agentTelemetry, borrar),

  // ── Se conservan ─────────────────────────────────────────────────────────
  directa('asientos', 'Asientos contables', s.journalEntries, { ...contable, fecha: s.journalEntries.entryDate }),
  directa('asientosRenglones', 'Renglones de los asientos', s.journalLines, contable),
  directa('terceros', 'Terceros de la contabilidad', s.thirdParties, contable),
  directa('tercerosPerfilTributario', 'Perfil tributario de terceros', s.thirdPartyTaxProfile, tributario),
  directa('planDeCuentas', 'Plan de cuentas', s.chartOfAccounts, contable),
  directa('periodos', 'Periodos contables', s.accountingPeriods, contable),
  directa('centrosDeCosto', 'Centros de costo', s.costCenters, contable),
  directa('cierresMensuales', 'Cierres mensuales', s.monthlyCloseRuns, contable),
  directa('activosFijos', 'Activos fijos', s.fixedAssets, contable),
  directa('diferidos', 'Activos diferidos', s.deferredAssets, contable),
  directa('provisiones', 'Parámetros de provisiones', s.provisionsConfig, parametros),
  directa('cuentasBancarias', 'Cuentas bancarias', s.bankAccounts, contable),
  directa('extractosImportados', 'Extractos importados', s.bankStatementImports, contable),
  directa('movimientosBancarios', 'Movimientos bancarios', s.bankTransactions, {
    ...contable,
    fecha: s.bankTransactions.postedAt,
  }),
  directa('conciliaciones', 'Conciliaciones bancarias', s.bankReconciliations, contable),
  directa(
    'reglasTributarias', 'Reglas tributarias propias',
    s.taxRules as unknown as TablaCatalogo & { workspaceId: PgColumn },
    parametros,
  ),
  directa('decisionesMotorTributario', 'Decisiones del motor tributario', s.taxEngineAudits, tributario),
  directa('hechosEmpresa', 'Hechos declarados por la empresa', s.workspaceFacts, tributario),
  directa('hechosCalculos', 'Cálculos hechos con esos datos', s.factDecisionRecords, tributario),
  directa('informes', 'Informes generados', s.reports, { ...contable, fecha: s.reports.createdAt }),
  directa('pymeLibros', 'Libros pyme', s.pymeBooks, contable),
  hija('pymeSoportes', 'Fotos de soportes', s.pymeUploads, s.pymeUploads.bookId, s.pymeBooks, {
    ...contable,
    fecha: s.pymeUploads.createdAt,
  }),
  hija('pymeRenglones', 'Renglones de libros pyme', s.pymeEntries, s.pymeEntries.bookId, s.pymeBooks, {
    ...contable,
    fecha: s.pymeEntries.entryDate,
  }),
  hija('pymeCategorias', 'Categorías de libros pyme', s.pymeCategories, s.pymeCategories.bookId, s.pymeBooks, contable),
  directa('pymePersonas', 'Personas y salarios del negocio', s.pymeEmpleados, {
    ...contable,
    fecha: s.pymeEmpleados.updatedAt,
  }),
];

/** Tablas que no son datos de una empresa, o que se tratan aparte. */
export const TABLAS_FUERA_DEL_CATALOGO: ReadonlyMap<PgTable, string> = new Map<PgTable, string>([
  [s.workspaces, 'Ficha de la empresa: se exporta y se depura aparte.'],
  [s.authUsers, 'Cuenta del titular: aparte.'],
  [s.authSessions, 'Cuenta del titular: aparte.'],
  [s.authAccounts, 'Cuenta del titular: aparte.'],
  [s.authVerifications, 'Cuenta del titular: aparte.'],
  [s.authSubscriptions, 'Cuenta del titular: aparte.'],
  [privacyConsents, 'Prueba de la autorización: se exporta y se conserva.'],
  [privacyRequests, 'Prueba del trámite: se exporta y se conserva.'],
  [s.verifiedCalendars, 'Calendario tributario público.'],
  [s.uvtConstants, 'Parámetro público.'],
  [s.macroFactors, 'Indicadores públicos.'],
]);
