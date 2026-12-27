// Rutas de privacidad contra Postgres real. Se omite sin UTOPIA_TEST_DATABASE_URL
// (ver src/lib/accounting/__tests__/db-harness.ts).

import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { HAS_TEST_DB, makeLedger, type TestLedger } from '@/lib/accounting/__tests__/db-harness';
import type { SolicitudTitular } from '@/lib/privacy/solicitudes';

const peticion = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  sesion: null as { user: { id: string; email: string; name: string } } | null,
}));

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (n: string) =>
      n === 'utopia_workspace_id' && peticion.cookie ? { value: peticion.cookie } : undefined,
    set: () => {},
  }),
}));
vi.mock('@/lib/auth/config', () => ({
  auth: { api: { getSession: async () => peticion.sesion } },
}));

const SECRETO = 'v1:gcm:SECRETO-ERP-NO-EXPORTAR';
const CLAVE = 'HASH-DE-CONTRASENA-NO-EXPORTAR';

const post = (cuerpo: unknown) =>
  new Request('http://localhost/api/privacidad', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' },
    body: JSON.stringify(cuerpo),
  });

interface Empresa {
  ledger: TestLedger;
  usuario: { id: string; email: string; name: string };
}

describe.skipIf(!HAS_TEST_DB)('rutas de privacidad', () => {
  let a: Empresa;
  let b: Empresa;
  const secretoPrevio = process.env.BETTER_AUTH_SECRET;

  async function mods() {
    const [{ getDb }, s, p] = await Promise.all([
      import('@/lib/db/client'),
      import('@/lib/db/schema'),
      import('@/lib/db/schema-privacy'),
    ]);
    return { db: getDb(), s, p };
  }

  async function crearEmpresa(marca: string): Promise<Empresa> {
    const { db, s } = await mods();
    const ledger = await makeLedger(`privacidad-${marca}`);
    const id = `user-${marca}-${randomUUID()}`;
    const usuario = { id, email: `${id}@ejemplo.test`, name: `Titular ${marca}` };
    await db.insert(s.authUsers).values(usuario);
    await db.insert(s.authAccounts).values({
      id: randomUUID(), accountId: id, providerId: 'credential', userId: id, password: CLAVE,
    });
    await db.insert(s.authSessions).values({
      id: randomUUID(), userId: id, token: `tok-${id}`, expiresAt: new Date('2030-01-01'),
    });
    await db.update(s.workspaces).set({ userId: id, nit: '900123456' }).where(eq(s.workspaces.id, ledger.workspaceId));
    await db.insert(s.erpCredentials).values({
      workspaceId: ledger.workspaceId, provider: 'siigo', label: `erp-${marca}`, encryptedSecret: SECRETO,
    });
    await db.insert(s.reports).values({
      workspaceId: ledger.workspaceId, kind: 'niif', title: `informe-${marca}`,
      data: { eco: ledger.workspaceId }, createdAt: new Date('2026-05-10T12:00:00Z'),
    });
    await db.insert(s.repairSessions).values({
      workspaceId: ledger.workspaceId, conversationId: randomUUID(), errorMessage: `reparacion-${marca}`, language: 'es',
    });
    await db.insert(s.ragChunks).values({ workspaceId: ledger.workspaceId, source: `doc-${marca}`, content: `indexado-${marca}`, embedding: Array(1536).fill(0) } as never);
    return { ledger, usuario };
  }

  function comoUsuario(e: Empresa) {
    process.env.BETTER_AUTH_SECRET = 'x'.repeat(40);
    peticion.sesion = { user: e.usuario };
    peticion.cookie = undefined;
  }
  function comoAnonimo(workspaceId: string) {
    delete process.env.BETTER_AUTH_SECRET;
    peticion.sesion = null;
    peticion.cookie = workspaceId;
  }

  beforeAll(async () => {
    a = await crearEmpresa('a');
    b = await crearEmpresa('b');
  });
  beforeEach(() => {
    delete process.env.BETTER_AUTH_SECRET;
    peticion.sesion = null;
    peticion.cookie = undefined;
    process.env.UTOPIA_ADMIN_TOKEN = 'token-de-prueba';
  });
  afterAll(() => {
    if (secretoPrevio === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = secretoPrevio;
    delete process.env.UTOPIA_ADMIN_TOKEN;
  });

  it('con auth activa y sin sesión, toda ruta responde 401 aunque haya cookie anónima', async () => {
    process.env.BETTER_AUTH_SECRET = 'x'.repeat(40);
    peticion.cookie = a.ledger.workspaceId;
    const [aut, exp, sol, sup, eje] = await Promise.all([
      import('../autorizacion/route'), import('../exportar/route'), import('../solicitudes/route'),
      import('../supresion/route'), import('../supresion/ejecutar/route'),
    ]);
    const respuestas = await Promise.all([
      aut.GET(), aut.POST(post({})), exp.GET(), sol.GET(), sol.POST(post({})),
      sup.GET(), sup.POST(post({})), eje.POST(post({})),
    ]);
    expect(respuestas.map((r) => r.status)).toEqual(Array(8).fill(401));
  });

  it('sin auth y sin empresa responde 401; la cookie de una empresa reclamada no sirve', async () => {
    const { GET } = await import('../exportar/route');
    expect((await GET()).status).toBe(401);
    comoAnonimo(a.ledger.workspaceId);
    expect((await GET()).status).toBe(401);
  });

  it('exporta lo propio, sin secretos, sin datos de otra empresa y sin el id de la empresa', async () => {
    comoUsuario(a);
    const { GET } = await import('../exportar/route');
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
    const texto = await res.text();
    const json = JSON.parse(texto);

    expect(json.completo).toBe(true);
    expect(json.cuenta.correo).toBe(a.usuario.email);
    expect(json.datos.informes[0].title).toBe('informe-a');
    expect(json.datos.terceros).toHaveLength(1);
    expect(json.datos.planDeCuentas.length).toBeGreaterThan(50);
    expect(json.datos.credencialesErp).toEqual([expect.objectContaining({ provider: 'siigo', label: 'erp-a' })]);

    for (const prohibido of [
      SECRETO, CLAVE, `tok-${a.usuario.id}`, a.ledger.workspaceId, b.ledger.workspaceId,
      'informe-b', 'reparacion-b', 'indexado-b', b.usuario.email,
    ]) {
      expect(texto.includes(prohibido), prohibido).toBe(false);
    }
  });

  it('pagina sin perder ni repetir filas', async () => {
    const { db, s } = await mods();
    const ledger = await makeLedger('privacidad-paginas');
    await db.insert(s.reports).values(
      Array.from({ length: 1203 }, (_, i) => ({ workspaceId: ledger.workspaceId, kind: 'x', title: `n${i}`, data: {} })),
    );
    comoAnonimo(ledger.workspaceId);
    const { GET } = await import('../exportar/route');
    const json = await (await GET()).json();
    expect(new Set(json.datos.informes.map((r: { title: string }) => r.title)).size).toBe(1203);
    expect(json.datos.informes).toHaveLength(1203);
  });

  it('la autorización la fecha y versiona el servidor, y exige una aceptación expresa', async () => {
    comoUsuario(a);
    const { GET, POST } = await import('../autorizacion/route');
    const antes = await (await GET()).json();
    expect(antes).toMatchObject({ estado: 'ninguno', pedir: true });

    const base = { accion: 'otorgada', canal: 'registro', versionMostrada: antes.versionVigente };
    expect((await POST(post({ ...base, acepta: false }))).status).toBe(400);
    expect((await POST(post(base))).status).toBe(400);
    const vieja = await POST(post({ ...base, acepta: true, versionMostrada: '1999-01-01' }));
    expect(vieja.status).toBe(409);

    const inicio = Date.now();
    const ok = await POST(post({ ...base, acepta: true, fecha: '2000-01-01', version: 'falsa' }));
    expect(ok.status).toBe(201);
    const { autorizacion } = await ok.json();
    expect(autorizacion.version).toBe(antes.versionVigente);
    expect(Math.abs(Date.parse(autorizacion.fecha) - inicio)).toBeLessThan(60_000);

    const { db, p } = await mods();
    const [fila] = await db.select().from(p.privacyConsents).where(eq(p.privacyConsents.id, autorizacion.id));
    expect(fila).toMatchObject({
      userId: a.usuario.id, titularCorreo: a.usuario.email, canal: 'registro', ip: '203.0.113.7',
      workspaceId: a.ledger.workspaceId,
    });
    expect(fila.politicaSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(await (await GET()).json()).toMatchObject({ estado: 'otorgada', pedir: false });

    comoUsuario(b);
    expect(await (await GET()).json()).toMatchObject({ estado: 'ninguno' });
  });

  it('la revocatoria deja constancia y se tramita como reclamo', async () => {
    comoUsuario(a);
    const { GET, POST } = await import('../autorizacion/route');
    const res = await POST(post({ accion: 'revocada' }));
    expect(res.status).toBe(201);
    expect((await res.json()).solicitud).toMatchObject({ tipo: 'revocatoria', estado: 'radicada' });
    expect(await (await GET()).json()).toMatchObject({ estado: 'revocada', pedir: false });
  });

  it('radica con vencimiento y no muestra solicitudes ajenas', async () => {
    comoUsuario(a);
    const { GET, POST } = await import('../solicitudes/route');
    const res = await POST(post({ tipo: 'consulta', correo: 'otro@ejemplo.test', descripcion: '¿Qué datos míos tienen guardados?' }));
    expect(res.status).toBe(201);
    const { solicitud } = await res.json();
    expect(solicitud.radicado).toMatch(/^PD-\d{8}-[2-9A-Z]{6}$/);
    const { fechaBogota, vencimientoLey1581 } = await import('@/lib/calendars/dias-habiles');
    expect(solicitud.venceEl).toBe(vencimientoLey1581('consulta', fechaBogota(new Date())).venceEl);

    const { db, p } = await mods();
    const [fila] = await db.select().from(p.privacyRequests).where(eq(p.privacyRequests.id, solicitud.id));
    expect(fila.titularCorreo).toBe(a.usuario.email);

    comoUsuario(b);
    const { solicitudes } = await (await GET()).json();
    expect(solicitudes).toEqual([]);
  });

  it('en la fase anónima el correo es obligatorio y la ejecución inmediata se niega', async () => {
    const ledger = await makeLedger('privacidad-anonimo');
    comoAnonimo(ledger.workspaceId);
    const sol = await import('../solicitudes/route');
    const cuerpo = { tipo: 'reclamo', descripcion: 'Corrijan mi dirección, por favor.' };
    expect((await sol.POST(post(cuerpo))).status).toBe(400);
    expect((await sol.POST(post({ ...cuerpo, correo: 'ana@ejemplo.test' }))).status).toBe(201);

    const sup = await import('../supresion/route');
    const paso1 = await (await sup.POST(post({ correo: 'ana@ejemplo.test' }))).json();
    expect(paso1.ejecutable).toBe(false);
    const eje = await import('../supresion/ejecutar/route');
    const res = await eje.POST(post({
      solicitudId: paso1.solicitud.id, frase: 'SUPRIMIR MIS DATOS', entiendeRetencion: true, cerrarCuenta: false,
    }));
    expect(res.status).toBe(403);
  });

  describe('supresión', () => {
    let solicitud: SolicitudTitular;
    const confirmar = (id: string, extra: object = {}) =>
      post({ solicitudId: id, frase: 'SUPRIMIR MIS DATOS', entiendeRetencion: true, cerrarCuenta: true, ...extra });

    const contar = async (workspaceId: string) => {
      const { db, s } = await mods();
      const de = async (tabla: typeof s.reports | typeof s.erpCredentials | typeof s.repairSessions | typeof s.thirdParties | typeof s.chartOfAccounts) =>
        db.$count(tabla, eq(tabla.workspaceId, workspaceId));
      return {
        informes: await de(s.reports), terceros: await de(s.thirdParties), cuentas: await de(s.chartOfAccounts),
        credenciales: await de(s.erpCredentials), reparaciones: await de(s.repairSessions),
        indexados: await db.$count(s.ragChunks, eq(s.ragChunks.workspaceId, workspaceId)),
      };
    };

    it('paso 1: radica, explica qué se conserva y no borra nada', async () => {
      comoUsuario(b);
      const antes = await contar(b.ledger.workspaceId);
      const { POST } = await import('../supresion/route');
      const res = await (await POST(post({}))).json();
      solicitud = res.solicitud;
      expect(res.ejecutable).toBe(true);
      expect(res.vistaPrevia.seSuprime).toContainEqual({ dato: 'Credenciales de ERP', registros: 1 });
      const informes = res.vistaPrevia.seConserva.find((r: { dato: string }) => r.dato === 'Informes generados');
      expect(informes.motivo).toContain('Ley 962 de 2005');
      expect(res.vistaPrevia.conservarAlMenosHasta).toBe('2036-05-10');
      expect(await contar(b.ledger.workspaceId)).toEqual(antes);
      // Repetir el paso 1 no abre otro trámite.
      expect((await (await POST(post({}))).json()).solicitud.id).toBe(solicitud.id);
    });

    it('sin frase exacta, sin reconocer la retención o desde otra cuenta no se ejecuta', async () => {
      const { POST } = await import('../supresion/ejecutar/route');
      comoUsuario(b);
      expect((await POST(confirmar(solicitud.id, { frase: 'suprimir' }))).status).toBe(400);
      expect((await POST(confirmar(solicitud.id, { entiendeRetencion: false }))).status).toBe(400);
      comoUsuario(a);
      expect((await POST(confirmar(solicitud.id))).status).toBe(404);
      expect((await contar(b.ledger.workspaceId)).credenciales).toBe(1);
    });

    it('con suscripción vigente no cierra la cuenta y no borra nada', async () => {
      const { db, s } = await mods();
      const id = randomUUID();
      await db.insert(s.authSubscriptions).values({ id, plan: 'pro', referenceId: b.usuario.id, status: 'active' });
      comoUsuario(b);
      const { POST } = await import('../supresion/ejecutar/route');
      const res = await POST(confirmar(solicitud.id));
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe('suscripcion_activa');
      expect(await contar(b.ledger.workspaceId)).toMatchObject({ credenciales: 1, reparaciones: 1, indexados: 1 });
      await db.delete(s.authSubscriptions).where(eq(s.authSubscriptions.id, id));
    });

    it('ejecuta una sola vez: borra lo suprimible y respeta libros, informes y otras empresas', async () => {
      const { db, s } = await mods();
      const antesB = await contar(b.ledger.workspaceId);
      const antesA = await contar(a.ledger.workspaceId);
      // Dos confirmaciones a la vez. Va sobre la función y no sobre la ruta porque
      // vitest no resuelve bien dos import() simultáneos de un módulo simulado.
      const { ejecutarSupresion } = await import('@/lib/privacy/supresion');
      const titular = { usuario: b.usuario, workspaceIds: [b.ledger.workspaceId] };
      const datos = { solicitudId: solicitud.id, frase: 'SUPRIMIR MIS DATOS', cerrarCuenta: true };
      const intentos = await Promise.allSettled([
        ejecutarSupresion(titular, datos),
        ejecutarSupresion(titular, datos),
      ]);
      expect(intentos.map((i) => i.status).sort()).toEqual(['fulfilled', 'rejected']);
      expect(intentos.find((i) => i.status === 'rejected')).toMatchObject({ reason: { codigo: 'ya_respondida' } });
      comoUsuario(b);
      const { POST } = await import('../supresion/ejecutar/route');
      expect((await POST(confirmar(solicitud.id))).status).toBe(409);

      const { listarDelTitular } = await import('@/lib/privacy/solicitudes');
      const final = (await listarDelTitular(titular)).find((x) => x.id === solicitud.id)!;
      expect(final.estado).toBe('respondida');
      expect(final.resultado!.suprimido['Credenciales de ERP']).toBe(1);
      expect(final.resultado!.retenido.length).toBeGreaterThan(0);
      expect(final.resultado!.conservarAlMenosHasta).toBe('2036-05-10');

      expect(await contar(b.ledger.workspaceId)).toEqual({
        ...antesB, credenciales: 0, reparaciones: 0, indexados: 0,
      });
      expect(await contar(a.ledger.workspaceId)).toEqual(antesA);

      const [ws] = await db.select().from(s.workspaces).where(eq(s.workspaces.id, b.ledger.workspaceId));
      expect(ws).toMatchObject({ nit: '900123456', userId: b.usuario.id });
      const [u] = await db.select().from(s.authUsers).where(eq(s.authUsers.id, b.usuario.id));
      expect(u.email).toMatch(/@titular\.invalid$/);
      expect(await db.$count(s.authSessions, eq(s.authSessions.userId, b.usuario.id))).toBe(0);
      expect(await db.$count(s.authAccounts, eq(s.authAccounts.userId, b.usuario.id))).toBe(0);
    });

    it('sin nada que conservar, vacía también la ficha de la empresa', async () => {
      const { db, s } = await mods();
      const id = `user-vacio-${randomUUID()}`;
      const usuario = { id, email: `${id}@ejemplo.test`, name: 'Sin libros' };
      await db.insert(s.authUsers).values(usuario);
      const [ws] = await db.insert(s.workspaces).values({ userId: id, name: 'Mi tienda', nit: '900999888' }).returning();
      comoUsuario({ usuario, ledger: { workspaceId: ws.id } as TestLedger });
      const paso1 = await import('../supresion/route');
      const { solicitud: sol } = await (await paso1.POST(post({}))).json();
      const { POST } = await import('../supresion/ejecutar/route');
      expect((await POST(confirmar(sol.id, { cerrarCuenta: false }))).status).toBe(200);
      const [despues] = await db.select().from(s.workspaces).where(eq(s.workspaces.id, ws.id));
      expect(despues).toMatchObject({ name: null, nit: null, userId: id });
      const [u] = await db.select().from(s.authUsers).where(eq(s.authUsers.id, id));
      expect(u.email).toBe(usuario.email);
    });
  });

  describe('administración', () => {
    const admin = (metodo: string, cuerpo?: unknown, token = 'token-de-prueba') =>
      new Request('http://localhost/api/admin/privacidad', {
        method: metodo,
        headers: { 'x-admin-token': token, 'content-type': 'application/json' },
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      });

    async function sembrar(tipo: 'consulta' | 'reclamo', recibida: string) {
      const { radicar } = await import('@/lib/privacy/solicitudes');
      return radicar(
        { usuario: a.usuario, workspaceIds: [a.ledger.workspaceId] },
        { tipo, descripcion: 'Solicitud de prueba.' },
        { ahora: new Date(recibida) },
      );
    }

    it('exige el token de administración', async () => {
      const { GET, PATCH } = await import('@/app/api/admin/privacidad/route');
      expect((await GET(admin('GET', undefined, 'malo'))).status).toBe(401);
      expect((await PATCH(admin('PATCH', {}, 'malo'))).status).toBe(401);
      delete process.env.UTOPIA_ADMIN_TOKEN;
      expect((await GET(admin('GET'))).status).toBe(503);
    });

    it('calcula el vencimiento con festivos trasladados y marca las vencidas', async () => {
      const r = await sembrar('consulta', '2026-07-01T15:00:00Z');
      expect(r.venceEl).toBe('2026-07-16'); // salta el lunes 13-jul (Ley 2578)
      const { listarParaAdmin } = await import('@/lib/privacy/solicitudes');
      const lista = await listarParaAdmin({ ahora: new Date('2026-07-10T15:00:00Z') });
      expect(lista.find((x) => x.id === r.id)).toMatchObject({
        diasHabilesRestantes: 3, vencida: false, prorrogaMaxima: '2026-07-24',
      });
      const despues = await listarParaAdmin({ ahora: new Date('2026-07-17T15:00:00Z') });
      expect(despues.find((x) => x.id === r.id)?.vencida).toBe(true);
      expect(JSON.stringify(lista)).not.toContain(a.ledger.workspaceId);
    });

    it('prorroga una vez y sólo dentro del término legal', async () => {
      const { gestionar } = await import('@/lib/privacy/solicitudes');
      const r = await sembrar('reclamo', '2026-07-01T15:00:00Z');
      const ahora = new Date('2026-07-22T15:00:00Z');
      const pedir = (hasta: string, cuando = ahora) =>
        gestionar(r.id, { accion: 'prorrogar', hasta, motivo: 'Falta un soporte externo.' }, cuando);
      await expect(pedir('2026-08-06')).rejects.toMatchObject({ codigo: 'prorroga_invalida' });
      await expect(pedir('2026-08-01')).rejects.toMatchObject({ codigo: 'prorroga_invalida' }); // sábado
      await expect(pedir('2026-08-05', new Date('2026-07-27T15:00:00Z'))).rejects.toMatchObject({ codigo: 'plazo_vencido' });
      expect(await pedir('2026-08-05')).toMatchObject({ limite: '2026-08-05', estado: 'en_tramite' });
      await expect(pedir('2026-08-04')).rejects.toMatchObject({ codigo: 'ya_prorrogada' });
    });

    it('responde una sola vez y el titular ve la respuesta', async () => {
      const { PATCH } = await import('@/app/api/admin/privacidad/route');
      const r = await sembrar('reclamo', new Date().toISOString());
      const cuerpo = { id: r.id, accion: 'responder', respuesta: 'Corregimos el dato solicitado.' };
      expect((await PATCH(admin('PATCH', cuerpo))).status).toBe(200);
      expect((await PATCH(admin('PATCH', cuerpo))).status).toBe(409);
      comoUsuario(a);
      const { GET } = await import('../solicitudes/route');
      const { solicitudes } = await (await GET()).json();
      expect(solicitudes.find((x: SolicitudTitular) => x.id === r.id).respuesta).toBe(cuerpo.respuesta);
    });
  });
});
