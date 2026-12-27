/**
 * Pone al día una base que se creó con `drizzle-kit push`.
 *
 * Ahí `db:migrate` no sirve: el registro de migraciones quedó atrás de la
 * estructura real y el migrador choca con lo que ya existe. Aquí las mismas
 * migraciones se recorren en orden saltando los objetos que ya están, y al final
 * el registro queda al día, de modo que `db:migrate` vuelve a funcionar.
 *
 * `revisarBase` sólo lee. `actualizarBase` hace todo en una transacción: si algo
 * falla, o si una tabla termina con menos filas, no cambia nada.
 */
import { is } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import type { ClientBase } from 'pg';
import * as schema from './schema';

export const CARPETA_MIGRACIONES = './src/lib/db/migrations';

type Tipo = 'tabla' | 'columna' | 'tipo' | 'indice' | 'relacion' | 'disparador' | 'funcion' | 'vista';
export interface Faltante {
  tipo: Tipo;
  nombre: string;
}

export interface Revision {
  faltantes: Faltante[];
  /** Migraciones que el registro no tiene como aplicadas. */
  sinRegistrar: number;
  /** Correcciones de datos que traen las migraciones 0022 y 0023. */
  datos: { reversos: number; crucesBancarios: number; empresasConPucAnterior: number };
  /** Asientos automáticos repetidos: impiden crear su índice de protección. */
  automaticosRepetidos: number;
  /** Columnas que admiten vacío en la base y no en el código, o al revés. */
  avisos: string[];
  /** `null` si falta y hay usuarios con más de una empresa. */
  empresaUnicaPorUsuario: 'esta' | 'falta' | 'repetidos';
  alDia: boolean;
}

const INDICE_AUTOMATICOS = 'je_auto_source_live_uniq';
const INDICE_USUARIO = 'workspaces_user_id_uq';
/** Postgres corta los nombres a 63 bytes. */
const corto = (nombre: string) => nombre.slice(0, 63);
const sinComentarios = (sql: string) => sql.replace(/^\s*--.*$/gm, '').trim();

const YA_EXISTE = {
  tabla: `select 1 from pg_tables where schemaname = 'public' and tablename = $1`,
  tipo: `select 1 from pg_type where typnamespace = 'public'::regnamespace and typname = $1`,
  indice: `select 1 from pg_indexes where schemaname = 'public' and indexname = $1`,
  relacion: `select 1 from pg_constraint where connamespace = 'public'::regnamespace and conname = $1`,
};

/** Objeto que crea una sentencia que falla si ya existe; `null` si se puede repetir. */
export function objetoQueCrea(sentencia: string): { tipo: keyof typeof YA_EXISTE; nombre: string } | null {
  const s = sinComentarios(sentencia);
  let m = /^CREATE TABLE "(\w+)"/i.exec(s);
  if (m) return { tipo: 'tabla', nombre: m[1] };
  m = /^CREATE TYPE (?:"public"\.)?"(\w+)"/i.exec(s);
  if (m) return { tipo: 'tipo', nombre: m[1] };
  m = /^CREATE (?:UNIQUE )?INDEX "(\w+)"/i.exec(s);
  if (m) return { tipo: 'indice', nombre: corto(m[1]) };
  m = /^ALTER TABLE "\w+"\s+ADD CONSTRAINT "(\w+)"/i.exec(s);
  if (m) return { tipo: 'relacion', nombre: corto(m[1]) };
  return null;
}

const todos = (texto: string, re: RegExp) => [...texto.matchAll(re)].map((m) => m[1]);

const columnasDe = (lista: string) => lista.replace(/["\s]/g, '');

/**
 * Relaciones que piden las migraciones, por contenido: `tabla(columnas)>destino`.
 * `db:push` les pone otro nombre, así que el nombre no sirve para compararlas.
 */
function relacionesEsperadas(texto: string): Map<string, string> {
  const re =
    /ALTER TABLE "(\w+)"\s+ADD CONSTRAINT "(\w+)"\s+(?:FOREIGN KEY\s*\(([^)]+)\)\s*REFERENCES\s+(?:"public"\.)?"(\w+)"|UNIQUE\s*\(([^)]+)\))/gi;
  return new Map(
    [...texto.matchAll(re)].map(([, tabla, nombre, foranea, destino, unica]) => [
      foranea ? `${tabla}(${columnasDe(foranea)})>${destino}` : `${tabla}(${columnasDe(unica)})`,
      corto(nombre),
    ]),
  );
}

/** Mismas claves que `relacionesEsperadas`, leídas de la base. */
const RELACIONES = `
  select c.oid, c.conname as nombre, t.relname as tabla,
         t.relname || '(' || (
           select string_agg(a.attname, ',' order by k.orden)
             from unnest(c.conkey) with ordinality k(num, orden)
             join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.num
         ) || ')' || coalesce('>' || f.relname, '') as clave
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    left join pg_class f on f.oid = c.confrelid
   where c.connamespace = 'public'::regnamespace and c.contype in ('f', 'u')`;

/** Lo que debe existir al final: lo que crean las migraciones más lo que lee el código. */
export function estructuraEsperada(sentencias: string[]) {
  const texto = sentencias.map(sinComentarios).join('\n');
  const tablas = new Set(todos(texto, /CREATE TABLE (?:IF NOT EXISTS )?"(\w+)"/gi));
  const indices = new Set(
    todos(texto, /CREATE (?:UNIQUE )?INDEX (?:IF NOT EXISTS )?"?(\w+)"?/gi).map(corto),
  );
  const columnas = new Map<string, boolean>();
  for (const tabla of Object.values(schema)) {
    if (!is(tabla, PgTable)) continue;
    const config = getTableConfig(tabla);
    tablas.add(config.name);
    for (const c of config.columns) columnas.set(`${config.name}.${c.name}`, !(c.notNull || c.primary));
    for (const i of config.indexes) if (i.config.name) indices.add(corto(i.config.name));
  }
  // La última definición es la que vale: 0022 reemplaza funciones de 0004b.
  const funciones = new Map(
    [...texto.matchAll(/CREATE OR REPLACE FUNCTION (\w+)\(\)[\s\S]*?AS \$\$([\s\S]*?)\$\$/gi)].map(
      (m) => [m[1], m[2]] as const,
    ),
  );
  return {
    tablas,
    indices,
    columnas,
    funciones,
    tipos: new Set(todos(texto, /CREATE TYPE (?:"public"\.)?"(\w+)"/gi)),
    relaciones: relacionesEsperadas(texto),
    disparadores: new Set(todos(texto, /CREATE TRIGGER (\w+)/gi)),
  };
}

const leerMigraciones = () => readMigrationFiles({ migrationsFolder: CARPETA_MIGRACIONES });

async function lista(db: ClientBase, sql: string): Promise<string[]> {
  const { rows } = await db.query<{ v: string }>(sql);
  return rows.map((r) => r.v);
}

const contar = async (db: ClientBase, sql: string) =>
  Number((await db.query<{ n: string }>(sql)).rows[0].n);

async function catalogo(db: ClientBase) {
  const leer = async (sql: string) => new Set(await lista(db, sql));
  return {
    tabla: await leer(`select tablename as v from pg_tables where schemaname = 'public'`),
    columna: new Map(
      (
        await db.query<{ v: string; n: boolean }>(
          `select table_name || '.' || column_name as v, is_nullable = 'YES' as n
             from information_schema.columns where table_schema = 'public'`,
        )
      ).rows.map((r) => [r.v, r.n] as const),
    ),
    indice: await leer(
      `select c.relname as v from pg_index i join pg_class c on c.oid = i.indexrelid
         where c.relnamespace = 'public'::regnamespace and i.indisvalid`,
    ),
    tipo: await leer(`select typname as v from pg_type where typnamespace = 'public'::regnamespace`),
    relacion: await leer(`select clave as v from (${RELACIONES}) r`),
    disparador: await leer(`select tgname as v from pg_trigger where not tgisinternal`),
    funciones: new Map(
      (
        await db.query<{ v: string; cuerpo: string }>(
          `select proname as v, prosrc as cuerpo from pg_proc where pronamespace = 'public'::regnamespace`,
        )
      ).rows.map((r) => [r.v, r.cuerpo] as const),
    ),
    vista: (await lista(
      db,
      `select definition as v from pg_views where schemaname = 'public' and viewname = 'pillar_kpis_view'`,
    ))[0],
  };
}

/** Fecha de la última migración registrada; es lo único que mira el migrador. */
async function ultimaRegistrada(db: ClientBase): Promise<number> {
  const [existe] = await lista(db, `select to_regclass('drizzle.__drizzle_migrations')::text as v`);
  if (!existe) return 0;
  return contar(db, `select coalesce(max(created_at), 0) as n from drizzle.__drizzle_migrations`);
}

/** Sólo lee. */
export async function revisarBase(db: ClientBase): Promise<Revision> {
  const migraciones = leerMigraciones();
  const esperada = estructuraEsperada(migraciones.flatMap((m) => m.sql));
  const actual = await catalogo(db);
  const hay = (...tablas: string[]) => tablas.every((t) => actual.tabla.has(t));

  const automaticosRepetidos = hay('journal_entries')
    ? await contar(
        db,
        `select count(*) as n from (
           select 1 from journal_entries
            where status = 'posted' and reversed_by_entry_id is null
              and source_type in ('depreciation', 'adjustment', 'closing')
              and (source_ref like 'period:%' or source_ref like 'fiscal-year:%')
            group by workspace_id, source_type, source_ref having count(*) > 1) d`,
      )
    : 0;

  const faltantes: Faltante[] = [];
  const falta = (tipo: Tipo, nombre: string) => faltantes.push({ tipo, nombre });
  for (const t of esperada.tablas) if (!actual.tabla.has(t)) falta('tabla', t);
  const avisos: string[] = [];
  for (const [c, admiteVacio] of esperada.columnas) {
    if (!actual.tabla.has(c.split('.')[0])) continue;
    if (!actual.columna.has(c)) falta('columna', c);
    else if (actual.columna.get(c) !== admiteVacio) avisos.push(c);
  }
  for (const t of esperada.tipos) if (!actual.tipo.has(t)) falta('tipo', t);
  for (const [clave, nombre] of esperada.relaciones) {
    if (!actual.relacion.has(clave)) falta('relacion', nombre);
  }
  for (const i of esperada.indices) {
    if (actual.indice.has(i) || (i === INDICE_AUTOMATICOS && automaticosRepetidos > 0)) continue;
    falta('indice', i);
  }
  for (const d of esperada.disparadores) if (!actual.disparador.has(d)) falta('disparador', d);
  for (const [f, cuerpo] of esperada.funciones) {
    if (sinComentarios(actual.funciones.get(f) ?? '') !== sinComentarios(cuerpo)) falta('funcion', f);
  }
  // La versión vigente excluye los asientos de cierre (0022).
  if (!actual.vista?.includes('closing')) falta('vista', 'pillar_kpis_view');

  const ultima = await ultimaRegistrada(db);
  const sinRegistrar = migraciones.filter((m) => m.folderMillis > ultima).length;

  const usuariosRepetidos = actual.columna.has('workspaces.user_id')
    ? await contar(
        db,
        `select count(*) as n from (select 1 from workspaces where user_id is not null
           group by user_id having count(*) > 1) d`,
      )
    : 0;

  return {
    faltantes,
    sinRegistrar,
    datos: {
      reversos: hay('journal_entries')
        ? await contar(db, `select count(*) as n from journal_entries where status = 'reversed'`)
        : 0,
      crucesBancarios: hay('bank_transactions')
        ? await contar(
            db,
            `select count(matched_journal_line_id) - count(distinct matched_journal_line_id) as n
               from bank_transactions`,
          )
        : 0,
      empresasConPucAnterior: hay('chart_of_accounts')
        ? await contar(
            db,
            `select count(distinct workspace_id) as n from chart_of_accounts
              where code = '2404' and name = 'IMPUESTO SOBRE LAS VENTAS POR PAGAR (IVA)'`,
          )
        : 0,
    },
    automaticosRepetidos,
    avisos,
    empresaUnicaPorUsuario: actual.indice.has(INDICE_USUARIO)
      ? 'esta'
      : usuariosRepetidos > 0
        ? 'repetidos'
        : 'falta',
    alDia: faltantes.length === 0 && sinRegistrar === 0,
  };
}

async function filasPorTabla(db: ClientBase): Promise<Map<string, number>> {
  const tablas = await lista(db, `select tablename as v from pg_tables where schemaname = 'public'`);
  if (tablas.length === 0) return new Map();
  const { rows } = await db.query<{ t: string; n: string }>(
    tablas.map((t) => `select '${t}' as t, count(*) as n from "${t}"`).join(' union all '),
  );
  return new Map(rows.map((r) => [r.t, Number(r.n)]));
}

/**
 * Agrega lo que falta, en una sola transacción. Lanza (y no cambia nada) si una
 * sentencia falla, si una tabla pierde filas o si al final todavía falta algo.
 */
export async function actualizarBase(db: ClientBase): Promise<Revision> {
  const migraciones = leerMigraciones();
  // REPEATABLE READ: el conteo de filas no se mezcla con lo que otros escriban.
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
  try {
    // Si la aplicación tiene ocupada una tabla, se desiste en vez de detenerla.
    await db.query(`SET LOCAL lock_timeout = '15s'`);
    const antes = await filasPorTabla(db);
    const relacionesAntes = new Map(
      (await db.query<{ oid: string; clave: string }>(RELACIONES)).rows.map((x) => [x.oid, x.clave]),
    );

    for (const m of migraciones) {
      for (const sentencia of m.sql) {
        if (!sinComentarios(sentencia)) continue;
        const objeto = objetoQueCrea(sentencia);
        if (objeto) {
          const { rowCount } = await db.query(YA_EXISTE[objeto.tipo], [objeto.nombre]);
          if (rowCount) continue;
        }
        try {
          await db.query(sentencia);
        } catch (err) {
          const inicio = sinComentarios(sentencia).split('\n')[0].slice(0, 120);
          throw new Error(`${err instanceof Error ? err.message : String(err)} — en: ${inicio}`, { cause: err });
        }
      }
    }

    // Varias migraciones vienen en bloque y repiten, con otro nombre, relaciones que
    // la base ya tenía. Se quitan esas copias recién creadas, nunca las de antes.
    const yaEstaban = new Set(relacionesAntes.values());
    const { rows: relaciones } = await db.query<{ oid: string; nombre: string; tabla: string; clave: string }>(
      RELACIONES,
    );
    for (const x of relaciones) {
      if (!relacionesAntes.has(x.oid) && yaEstaban.has(x.clave)) {
        await db.query(`ALTER TABLE "${x.tabla}" DROP CONSTRAINT "${x.nombre}"`);
      }
    }

    const despues = await filasPorTabla(db);
    for (const [tabla, n] of antes) {
      if ((despues.get(tabla) ?? 0) < n) throw new Error(`La tabla ${tabla} quedaría con menos filas.`);
    }

    await db.query('CREATE SCHEMA IF NOT EXISTS drizzle');
    await db.query(
      `CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations
         (id serial PRIMARY KEY, hash text NOT NULL, created_at bigint)`,
    );
    const ultima = await ultimaRegistrada(db);
    for (const m of migraciones.filter((x) => x.folderMillis > ultima)) {
      await db.query(`INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)`, [
        m.hash,
        m.folderMillis,
      ]);
    }

    const final = await revisarBase(db);
    if (!final.alDia) {
      const nombres = final.faltantes.map((f) => `${f.tipo} ${f.nombre}`).join(', ');
      throw new Error(`Después de aplicar los cambios todavía falta: ${nombres}`);
    }
    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK').catch(() => {});
    throw new Error(`${err instanceof Error ? err.message : String(err)}\nNo se cambió nada.`, { cause: err });
  }

  // 0020 va aparte: CONCURRENTLY no admite transacción y no detiene la aplicación.
  const revision = await revisarBase(db);
  if (revision.empresaUnicaPorUsuario === 'falta') {
    // Un intento anterior interrumpido deja el índice a medias y con el nombre ocupado.
    await db.query(`DROP INDEX CONCURRENTLY IF EXISTS ${INDICE_USUARIO}`);
    await db.query(
      `CREATE UNIQUE INDEX CONCURRENTLY ${INDICE_USUARIO} ON workspaces (user_id) WHERE user_id IS NOT NULL`,
    );
  }
  return revisarBase(db);
}
