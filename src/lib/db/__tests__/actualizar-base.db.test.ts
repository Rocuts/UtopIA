// Contra Postgres real (ver src/lib/accounting/__tests__/db-harness.ts). Crea su
// propia base temporal en el mismo servidor y la borra al terminar.
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actualizarBase, revisarBase } from '../actualizar-base';

const URL_PRUEBAS = process.env.UTOPIA_TEST_DATABASE_URL ?? '';
const NOMBRE = `actualizar_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const WS = '00000000-0000-4000-8000-000000000001';

/** Deja la base como una de `db:push`: sin registro, con piezas viejas y otras ausentes. */
const ATRASAR = `
  DROP TABLE subscription;
  ALTER TABLE workspaces DROP COLUMN empleador_beneficiario_114_1;
  DROP INDEX workspaces_user_id_uq;
  ALTER TABLE tax_rules RENAME CONSTRAINT tax_rules_workspace_id_workspaces_id_fk TO nombre_de_push;
  CREATE OR REPLACE FUNCTION assert_je_immutable() RETURNS TRIGGER AS $$ BEGIN RETURN NEW; END; $$ LANGUAGE plpgsql;
  DELETE FROM drizzle.__drizzle_migrations WHERE created_at > 1778297845647;`;

describe.skipIf(!URL_PRUEBAS)('actualizarBase sobre Postgres', () => {
  let servidor: Client;
  let db: Client;

  beforeAll(async () => {
    servidor = new Client({ connectionString: URL_PRUEBAS });
    await servidor.connect();
    await servidor.query(`CREATE DATABASE ${NOMBRE}`);
    const url = new URL(URL_PRUEBAS);
    url.pathname = `/${NOMBRE}`;
    db = new Client({ connectionString: url.toString() });
    await db.connect();
  }, 30_000);

  afterAll(async () => {
    await db?.end();
    await servidor?.query(`DROP DATABASE IF EXISTS ${NOMBRE}`);
    await servidor?.end();
  }, 30_000);

  const faltantes = async () => (await revisarBase(db)).faltantes.map((f) => f.nombre).sort();

  it('completa una base atrasada sin perder datos ni repetir relaciones', async () => {
    expect((await actualizarBase(db)).alDia).toBe(true);
    await db.query(`INSERT INTO workspaces (id, name) VALUES ($1, 'Empresa')`, [WS]);
    await db.query(ATRASAR);
    expect(await faltantes()).toEqual([
      'assert_je_immutable',
      'subscription',
      'subscription_reference_id_idx',
      'subscription_stripe_customer_id_idx',
      'subscription_stripe_subscription_id_idx',
      'workspaces.empleador_beneficiario_114_1',
    ]);

    const final = await actualizarBase(db);
    expect(final).toMatchObject({ alDia: true, sinRegistrar: 0, avisos: [], empresaUnicaPorUsuario: 'esta' });
    expect((await db.query('SELECT name FROM workspaces')).rows).toEqual([{ name: 'Empresa' }]);
    const { rows } = await db.query(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'tax_rules'::regclass AND contype = 'f'`,
    );
    expect(rows).toEqual([{ conname: 'nombre_de_push' }]);
  }, 60_000);

  it('si algo falla no cambia nada', async () => {
    await db.query(ATRASAR.replace('nombre_de_push', 'otro').replace('tax_rules_workspace_id_workspaces_id_fk', 'nombre_de_push'));
    await db.query('ALTER TABLE erp_credentials DROP CONSTRAINT erp_credentials_workspace_provider_uniq');
    await db.query(
      `INSERT INTO erp_credentials (workspace_id, provider, label, encrypted_secret)
         SELECT $1::uuid, 'siigo', 'x', 'x' FROM generate_series(1, 2)`,
      [WS],
    );
    const antes = await revisarBase(db);
    await expect(actualizarBase(db)).rejects.toThrow('No se cambió nada');
    expect(await revisarBase(db)).toEqual(antes);
  }, 60_000);
});
