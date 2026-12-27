// ─── Protección de datos personales (Ley 1581 de 2012) ──────────────────────
//
//   privacy_consents   ← prueba de la autorización del titular (arts. 9 y 17 b).
//   privacy_requests   ← consultas, reclamos, revocatorias y supresiones
//                        (arts. 14 y 15) con su vencimiento en días hábiles.
//
// Ninguna de las dos referencia "user"(id): la prueba de la autorización y del
// trámite debe sobrevivir a la supresión de la cuenta. `workspace_id` sí lleva
// FK, con ON DELETE SET NULL por la misma razón.
//
// Migración: 0024_privacidad.sql. Mapa de datos: docs/PROTECCION_DE_DATOS.md.

import {
  boolean,
  date,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { workspaces } from './schema';

export const privacyConsents = pgTable(
  'privacy_consents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, {
      onDelete: 'set null',
    }),
    /** Id de BetterAuth. null en la fase anónima. Sin FK a propósito. */
    userId: text('user_id'),
    /** Correo de la cuenta al autorizar: identifica al titular en la prueba. */
    titularCorreo: text('titular_correo'),
    /** 'otorgada' | 'revocada'. Cada cambio es una fila nueva; nunca UPDATE. */
    accion: varchar('accion', { length: 16 }).notNull(),
    /** Versión de la política vigente en el SERVIDOR al momento del registro. */
    politicaVersion: varchar('politica_version', { length: 48 }).notNull(),
    /** sha256 del texto de la política: prueba QUÉ se autorizó. */
    politicaSha256: varchar('politica_sha256', { length: 64 }).notNull(),
    /** false si al autorizar faltaban los datos legales del responsable. */
    responsableIdentificado: boolean('responsable_identificado').notNull(),
    finalidades: jsonb('finalidades').$type<string[]>().notNull(),
    /** 'registro' | 'ingreso' | 'ajustes'. */
    canal: varchar('canal', { length: 16 }).notNull(),
    ip: varchar('ip', { length: 64 }),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('pc_user_idx').on(t.userId, t.createdAt),
    index('pc_workspace_idx').on(t.workspaceId, t.createdAt),
  ],
);

/** Resultado de una supresión ejecutada: qué se borró, qué se conserva y por qué. */
export interface ResultadoSupresion {
  ejecutadaEn: string;
  cuentaCerrada: boolean;
  suprimido: Record<string, number>;
  retenido: Array<{ dato: string; registros: number; motivo: string }>;
  conservarAlMenosHasta: string | null;
}

export const privacyRequests = pgTable(
  'privacy_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Número que se entrega al titular. */
    radicado: varchar('radicado', { length: 24 }).notNull(),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, {
      onDelete: 'set null',
    }),
    userId: text('user_id'),
    /** 'consulta' | 'reclamo' | 'revocatoria' | 'supresion'. */
    tipo: varchar('tipo', { length: 16 }).notNull(),
    titularNombre: text('titular_nombre'),
    titularCorreo: text('titular_correo').notNull(),
    descripcion: text('descripcion').notNull(),
    /** 'radicada' | 'en_tramite' | 'respondida'. */
    estado: varchar('estado', { length: 16 }).notNull().default('radicada'),
    recibidaAt: timestamp('recibida_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** Día calendario de vencimiento en Colombia ('YYYY-MM-DD'). */
    venceEl: date('vence_el', { mode: 'string' }).notNull(),
    prorrogaHasta: date('prorroga_hasta', { mode: 'string' }),
    prorrogaMotivo: text('prorroga_motivo'),
    respondidaAt: timestamp('respondida_at', { withTimezone: true }),
    respuesta: text('respuesta'),
    resultado: jsonb('resultado').$type<ResultadoSupresion>(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('pr_radicado_uniq').on(t.radicado),
    index('pr_user_idx').on(t.userId, t.recibidaAt),
    index('pr_workspace_idx').on(t.workspaceId, t.recibidaAt),
    index('pr_vencimiento_idx').on(t.estado, t.venceEl),
  ],
);

export type PrivacyConsent = typeof privacyConsents.$inferSelect;
export type PrivacyRequest = typeof privacyRequests.$inferSelect;
