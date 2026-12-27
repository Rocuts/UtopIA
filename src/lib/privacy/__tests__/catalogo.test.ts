import { describe, expect, it } from 'vitest';
import { getTableColumns, getTableName, is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';

import * as schema from '@/lib/db/schema';
import * as schemaPrivacy from '@/lib/db/schema-privacy';
import { CATALOGO, TABLAS_FUERA_DEL_CATALOGO } from '../catalogo';

const exportados: unknown[] = [...Object.values(schema), ...Object.values(schemaPrivacy)];
const tablas = [...new Set(exportados.filter((v): v is PgTable => is(v, PgTable)))];

/** Contadores de consumo y huellas de integridad de cierres: no son secretos. */
const NO_SECRETAS =
  /^((input|output|reasoning|cachedInput|firstPassReasoning)Tokens|(previousP|p)eriodHash)$/;

describe('catálogo de datos por empresa', () => {
  it('cubre todas las tablas del esquema', () => {
    const cubiertas = new Set<string>([
      ...CATALOGO.map((e) => getTableName(e.tabla)),
      ...[...TABLAS_FUERA_DEL_CATALOGO.keys()].map((t) => getTableName(t)),
    ]);
    const huerfanas = tablas.map((t) => getTableName(t)).filter((n) => !cubiertas.has(n));
    // Si esto falla: declare la tabla nueva en src/lib/privacy/catalogo.ts
    // (se suprime o se retiene, y con qué norma).
    expect(huerfanas).toEqual([]);
  });

  it('no repite tablas ni claves, y toda retención lleva motivo', () => {
    expect(new Set(CATALOGO.map((e) => e.clave)).size).toBe(CATALOGO.length);
    expect(new Set(CATALOGO.map((e) => getTableName(e.tabla))).size).toBe(CATALOGO.length);
    for (const e of CATALOGO) {
      if (e.accion === 'retener') expect(e.motivo, e.clave).toBeTruthy();
    }
  });

  it('los libros, soportes e informes nunca se suprimen', () => {
    const retenidas = new Set(
      CATALOGO.filter((e) => e.accion === 'retener').map((e) => getTableName(e.tabla)),
    );
    for (const t of [
      'journal_entries', 'journal_lines', 'third_parties', 'bank_transactions',
      'pyme_entries', 'pyme_uploads', 'pyme_empleados', 'reports',
    ]) {
      expect(retenidas.has(t), t).toBe(true);
    }
  });

  it('las tablas con secretos se exportan sólo por lista blanca, sin el secreto', () => {
    const secreto = /secret|hash|tokens?$|password|encrypted|p256dh|auth$|endpoint$/i;
    for (const e of CATALOGO) {
      const columnas = Object.keys(getTableColumns(e.tabla));
      const conSecreto = columnas.filter((c) => secreto.test(c) && !NO_SECRETAS.test(c));
      if (conSecreto.length === 0 || e.noExportar) continue;
      expect(e.soloColumnas, `${e.clave}: ${conSecreto.join(', ')}`).toBeDefined();
      for (const c of conSecreto) expect(e.soloColumnas, e.clave).not.toContain(c);
    }
  });

  it('las columnas de cada lista blanca existen', () => {
    for (const e of CATALOGO) {
      const columnas = Object.keys(getTableColumns(e.tabla));
      for (const c of e.soloColumnas ?? []) expect(columnas, `${e.clave}.${c}`).toContain(c);
    }
  });
});
