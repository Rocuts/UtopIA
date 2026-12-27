// scripts/db-actualizar.ts
//
// Pone al día la base de datos cuando `db:migrate` no puede (bases creadas con
// `db:push`). Qué hace y qué garantiza: src/lib/db/actualizar-base.ts.
//
//   npm run db:actualizar                # sólo lee y dice qué falta
//   npm run db:actualizar -- --aplicar   # agrega lo que falta, previa confirmación
//
// No lee .env.local a propósito: ahí suele estar la base de desarrollo. Pide la
// dirección de conexión, sin mostrarla, o usa DATABASE_URL si ya está definida.

import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { Client } from 'pg';
import { actualizarBase, revisarBase, type Revision } from '../src/lib/db/actualizar-base';

function preguntar(texto: string, oculta = false): Promise<string> {
  let muda = false;
  const salida = new Writable({
    write(trozo, _codificacion, listo) {
      if (!muda) process.stdout.write(trozo);
      listo();
    },
  });
  const rl = createInterface({ input: process.stdin, output: salida, terminal: process.stdin.isTTY });
  return new Promise((resolve) => {
    rl.question(texto, (respuesta) => {
      rl.close();
      if (oculta) process.stdout.write('\n');
      resolve(respuesta.trim());
    });
    muda = oculta;
  });
}

const PLURAL: Record<Revision['faltantes'][number]['tipo'], string> = {
  tabla: 'Tablas',
  columna: 'Columnas',
  tipo: 'Tipos de dato',
  indice: 'Índices',
  relacion: 'Relaciones entre tablas',
  disparador: 'Reglas de protección',
  funcion: 'Funciones (faltan o están desactualizadas)',
  vista: 'Vistas (faltan o están desactualizadas)',
};

function mostrar(r: Revision): void {
  if (r.alDia) console.log('\nLa estructura está al día.');
  else if (r.faltantes.length === 0) {
    console.log(`\nNo falta ninguna pieza; sólo hay que anotar ${r.sinRegistrar} cambios en el registro.`);
  } else {
    console.log('\nFalta agregar:');
    for (const [tipo, titulo] of Object.entries(PLURAL)) {
      const nombres = r.faltantes.filter((f) => f.tipo === tipo).map((f) => f.nombre);
      if (nombres.length > 0) console.log(`  ${titulo} (${nombres.length}): ${nombres.join(', ')}`);
    }
  }
  if (r.sinRegistrar > 0) {
    const { reversos, crucesBancarios, empresasConPucAnterior } = r.datos;
    console.log('\nDatos que se corrigen al aplicar:');
    if (reversos + crucesBancarios + empresasConPucAnterior === 0) console.log('  Ninguno.');
    if (reversos > 0) {
      console.log(`  ${reversos} asientos reversados vuelven a "contabilizado", para que neteen con su reverso.`);
    }
    if (crucesBancarios > 0) {
      console.log(`  ${crucesBancarios} cruces bancarios repetidos se sueltan; queda el manual o el más antiguo.`);
    }
    if (empresasConPucAnterior > 0) {
      console.log(
        `  ${empresasConPucAnterior} empresas con el plan de cuentas anterior: se agregan cuentas del Decreto 2650 y` +
          ' se corrige el nombre de las que no tienen movimientos.',
      );
    }
  }
  if (r.automaticosRepetidos > 0) {
    console.log(
      `\nAviso: hay ${r.automaticosRepetidos} asientos automáticos repetidos (depreciación, ajustes o cierre).` +
        ' Revérselos y vuelva a ejecutar esto para crear la protección contra repetidos.',
    );
  }
  if (r.empresaUnicaPorUsuario === 'falta') {
    console.log('\nFalta la protección que impide que un usuario quede con dos empresas; también se agrega.');
  } else if (r.empresaUnicaPorUsuario === 'repetidos') {
    console.log('\nAviso: hay usuarios con más de una empresa. Esa protección no se puede crear hasta resolverlo.');
  }
  // Antes de aplicar no dice nada útil: la 0022 corrige las que se conocen.
  if (r.alDia && r.avisos.length > 0) {
    console.log(`\nAviso: estas columnas admiten vacío de forma distinta al código: ${r.avisos.join(', ')}.`);
  }
}

async function main() {
  const url = process.env.DATABASE_URL || (await preguntar('Dirección de conexión de la base (no se muestra): ', true));
  let destino: URL;
  try {
    destino = new URL(url);
  } catch {
    throw new Error('Esa dirección no es válida. Debe empezar por postgresql://');
  }
  console.log(`Base: ${decodeURIComponent(destino.pathname.slice(1))} en ${destino.hostname}`);

  const db = new Client({ connectionString: url });
  db.on('notice', (n) => {
    // Los «ya existe, se omite» son ruido; lo demás lo dicen las migraciones.
    if (n.severity === 'NOTICE' && !/already exists|does not exist/.test(n.message ?? '')) console.log(`  · ${n.message}`);
  });
  await db.connect();
  try {
    await db.query('BEGIN READ ONLY');
    const revision = await revisarBase(db);
    await db.query('COMMIT');
    mostrar(revision);

    const pendiente = !revision.alDia || revision.empresaUnicaPorUsuario === 'falta';
    if (!process.argv.includes('--aplicar')) {
      console.log('\nNo se cambió nada.');
      if (pendiente) console.log('Para aplicar los cambios: npm run db:actualizar -- --aplicar');
      return;
    }
    if (!pendiente) return;

    console.log('\nAntes de seguir, cree una copia de la base (en Neon: Branches → New branch).');
    if ((await preguntar('Escriba APLICAR para continuar: ')) !== 'APLICAR') {
      console.log('No se cambió nada.');
      return;
    }
    mostrar(await actualizarBase(db));
    console.log('\nListo. Ninguna tabla perdió filas.');
  } finally {
    await db.end();
  }
}

main().catch((err: unknown) => {
  console.error(`\nNo se pudo completar: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
