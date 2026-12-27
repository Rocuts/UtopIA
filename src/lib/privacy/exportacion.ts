// ---------------------------------------------------------------------------
// Exportación de los datos del titular (derecho de acceso, Ley 1581 art. 8).
//
// Se emite por trozos: un libro puede tener cientos de miles de renglones y no
// debe cargarse entero en memoria.
//
// Nunca salen: secretos (credenciales, llaves, contraseñas, tokens), claves de
// notificación del navegador, ni el id de la empresa, que en la fase anónima
// equivale a la credencial de acceso.
// ---------------------------------------------------------------------------

import 'server-only';
import { and, asc, desc, eq, getTableColumns, gt, inArray } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

import { getDb } from '@/lib/db/client';
import {
  apiTrialBalances,
  authAccounts,
  authSessions,
  authSubscriptions,
  authUsers,
  workspaces,
} from '@/lib/db/schema';
import { privacyConsents } from '@/lib/db/schema-privacy';
import { decryptSecret } from '@/lib/security/vault';
import type { EntradaCatalogo } from './catalogo';
import { politicaVigente } from './consentimiento';
import { perteneceA, type Titular } from './contexto';
import { listarDelTitular } from './solicitudes';
import { catalogoPresente, filtroEmpresas } from './tablas';

const PAGINA = 500;
/** Columnas internas que no aportan nada al titular o no deben salir. */
const COLUMNAS_INTERNAS = new Set(['workspaceId', 'userId', 'embedding']);

function columnasExportables(e: EntradaCatalogo): Record<string, PgColumn> {
  const todas = getTableColumns(e.tabla) as Record<string, PgColumn>;
  const permitidas = e.soloColumnas
    ? e.soloColumnas
    : Object.keys(todas).filter((c) => !COLUMNAS_INTERNAS.has(c));
  return Object.fromEntries(permitidas.map((c) => [c, todas[c]]));
}

async function* filas(e: EntradaCatalogo, ids: string[]): AsyncGenerator<Record<string, unknown>> {
  const conRenglones = e.tabla === (apiTrialBalances as unknown);
  const seleccion: Record<string, PgColumn> = {
    ...columnasExportables(e),
    // Alias propio: hace falta para paginar aunque `id` no se exporte.
    _cursor: e.tabla.id,
    ...(conRenglones ? { _cifrado: apiTrialBalances.rawRowsEncrypted } : {}),
  };
  let cursor: string | null = null;
  for (;;) {
    const pagina: Record<string, unknown>[] = await getDb()
      .select(seleccion)
      .from(e.tabla)
      .where(and(filtroEmpresas(e, ids), cursor ? gt(e.tabla.id, cursor) : undefined))
      .orderBy(asc(e.tabla.id))
      .limit(conRenglones ? 5 : PAGINA);
    if (pagina.length === 0) return;
    for (const { _cursor, _cifrado, ...fila } of pagina) {
      cursor = _cursor as string;
      if (conRenglones) {
        try {
          fila.renglones = JSON.parse(decryptSecret(_cifrado as string));
        } catch {
          fila.renglones = null;
          fila.aviso = 'No se pudieron descifrar los renglones de esta remisión.';
        }
      }
      yield fila;
    }
  }
}

async function datosDeCuenta(t: Titular) {
  if (!t.usuario) return null;
  const db = getDb();
  const id = t.usuario.id;
  const [[usuario], sesiones, accesos, suscripciones] = await Promise.all([
    db
      .select({
        nombre: authUsers.name,
        nombreVisible: authUsers.displayName,
        correo: authUsers.email,
        correoVerificado: authUsers.emailVerified,
        imagen: authUsers.image,
        creada: authUsers.createdAt,
        actualizada: authUsers.updatedAt,
      })
      .from(authUsers)
      .where(eq(authUsers.id, id)),
    db
      .select({
        inicio: authSessions.createdAt,
        vence: authSessions.expiresAt,
        ip: authSessions.ipAddress,
        navegador: authSessions.userAgent,
      })
      .from(authSessions)
      .where(eq(authSessions.userId, id)),
    db
      .select({ metodo: authAccounts.providerId, creado: authAccounts.createdAt })
      .from(authAccounts)
      .where(eq(authAccounts.userId, id)),
    db
      .select({
        plan: authSubscriptions.plan,
        estado: authSubscriptions.status,
        desde: authSubscriptions.periodStart,
        hasta: authSubscriptions.periodEnd,
      })
      .from(authSubscriptions)
      .where(eq(authSubscriptions.referenceId, id)),
  ]);
  return { ...usuario, sesiones, metodosDeAcceso: accesos, suscripciones };
}

async function* trozos(t: Titular): AsyncGenerator<string> {
  const db = getDb();
  const empresas = t.workspaceIds.length
    ? await db.select().from(workspaces).where(inArray(workspaces.id, t.workspaceIds))
    : [];
  const autorizaciones = await db
    .select({
      accion: privacyConsents.accion,
      fecha: privacyConsents.createdAt,
      versionPolitica: privacyConsents.politicaVersion,
      huellaPolitica: privacyConsents.politicaSha256,
      finalidades: privacyConsents.finalidades,
      canal: privacyConsents.canal,
      ip: privacyConsents.ip,
      navegador: privacyConsents.userAgent,
    })
    .from(privacyConsents)
    .where(perteneceA(t, privacyConsents))
    .orderBy(desc(privacyConsents.createdAt));

  const cabecera = {
    formato: 'utopia-datos-titular/1',
    generadoEn: new Date().toISOString(),
    politica: politicaVigente().version,
    noIncluido:
      'Las credenciales de ERP, llaves de la API, contraseñas y claves de notificación existen, pero no se exportan. Las conversaciones del chat están en su navegador, no en el servidor.',
    cuenta: await datosDeCuenta(t),
    empresas: empresas.map((e) => ({ ...e, id: undefined, userId: undefined })),
    autorizaciones,
    solicitudes: await listarDelTitular(t),
  };
  yield `${JSON.stringify(cabecera).slice(0, -1)},"datos":{`;

  let primera = true;
  for (const e of t.workspaceIds.length ? await catalogoPresente() : []) {
    if (e.noExportar) continue;
    yield `${primera ? '' : ','}${JSON.stringify(e.clave)}:[`;
    primera = false;
    let coma = '';
    for await (const fila of filas(e, t.workspaceIds)) {
      yield coma + JSON.stringify(fila);
      coma = ',';
    }
    yield ']';
  }
  // `completo` va al final: si la descarga se corta, el JSON no cierra.
  yield '},"completo":true}';
}

/** Texto JSON por trozos, con el id de la empresa tachado donde aparezca. */
export async function* exportarDatos(t: Titular): AsyncGenerator<string> {
  for await (const trozo of trozos(t)) {
    yield t.workspaceIds.reduce((s, id) => s.replaceAll(id, '[id de empresa omitido]'), trozo);
  }
}
