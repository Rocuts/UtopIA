import { readMigrationFiles } from 'drizzle-orm/migrator';
import { describe, expect, it } from 'vitest';
import { CARPETA_MIGRACIONES, estructuraEsperada, objetoQueCrea } from '../actualizar-base';

const sentencias = readMigrationFiles({ migrationsFolder: CARPETA_MIGRACIONES }).flatMap((m) => m.sql);

describe('actualización de una base creada con db:push', () => {
  it('reconoce el objeto de cada sentencia que falla al repetirse', () => {
    expect(objetoQueCrea('-- nota\nCREATE TABLE "pyme_books" (')).toEqual({ tipo: 'tabla', nombre: 'pyme_books' });
    expect(objetoQueCrea(`CREATE TYPE "public"."fact_kind" AS ENUM('a')`)).toEqual({ tipo: 'tipo', nombre: 'fact_kind' });
    expect(objetoQueCrea('CREATE UNIQUE INDEX "uq_active_fact" ON "workspace_facts"')).toEqual({
      tipo: 'indice',
      nombre: 'uq_active_fact',
    });
    expect(objetoQueCrea('CREATE TABLE IF NOT EXISTS "x" (')).toBeNull();
  });

  // Protege migraciones futuras: si una sentencia no se puede repetir y el
  // actualizador no la reconoce, fallaría contra producción.
  it('no hay migraciones con sentencias irrepetibles que no reconozca', () => {
    const irrepetibles = sentencias
      .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
      .filter(
        (s) =>
          /^(CREATE (TABLE|TYPE|UNIQUE INDEX|INDEX|SEQUENCE|SCHEMA|VIEW|FUNCTION)|ALTER TABLE[\s\S]*? ADD|ALTER TYPE|DROP (TABLE|TYPE|INDEX|COLUMN))/i.test(s) &&
          !/IF (NOT )?EXISTS/i.test(s) &&
          !/^DROP TABLE wp10_/.test(s),
      );
    expect(irrepetibles.length).toBeGreaterThan(20);
    expect(irrepetibles.filter((s) => !objetoQueCrea(s))).toEqual([]);
  });

  it('compara las relaciones por contenido y se queda con la última versión de cada función', () => {
    const { relaciones, funciones, tablas } = estructuraEsperada(sentencias);
    expect(relaciones.get('erp_credentials(workspace_id,provider)')).toBe('erp_credentials_workspace_provider_uniq');
    expect(relaciones.get('tax_rules(workspace_id)>workspaces')).toBeDefined();
    expect(funciones.get('assert_je_immutable')).toContain('reversed_by_entry_id');
    expect(tablas.has('subscription')).toBe(true);
  });
});
