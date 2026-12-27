// Listar y quitar conexiones ERP contra Postgres real. Se omite sin
// UTOPIA_TEST_DATABASE_URL (ver src/lib/accounting/__tests__/db-harness.ts).
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HAS_TEST_DB } from '@/lib/accounting/__tests__/db-harness';

const peticion = vi.hoisted(() => ({ empresa: '' }));
vi.mock('@/lib/auth/require-session', () => ({ requireAuthSession: async () => ({ ok: true }) }));
vi.mock('@/lib/db/workspace', () => ({
  getOrCreateWorkspace: async () => ({ id: peticion.empresa }),
  requireWorkspace: async () => ({ id: peticion.empresa }),
}));
vi.mock('@/lib/db/activity-log', () => ({ logApiActivity: async () => {} }));

const PRIVADO = {
  username: 'usuario@ejemplo.test',
  baseUrl: 'https://erp.ejemplo.test',
  clientId: 'cliente-de-prueba',
  companyId: 'empresa-de-prueba',
  webhookSecret: 'token-de-prueba',
};

const desconectar = async (cuerpo: unknown) => {
  const { POST } = await import('../disconnect/route');
  return POST(
    new Request('http://localhost/api/erp/disconnect', { method: 'POST', body: JSON.stringify(cuerpo) }),
  );
};
const listar = async () => {
  const { GET } = await import('../status/route');
  return GET();
};

describe.skipIf(!HAS_TEST_DB)('conexiones ERP de la empresa', () => {
  let a: string;
  let b: string;

  async function mods() {
    const [{ getDb }, s] = await Promise.all([import('@/lib/db/client'), import('@/lib/db/schema')]);
    return { db: getDb(), s };
  }
  async function conectar(workspaceId: string, provider: string, label = provider) {
    const { db, s } = await mods();
    const [fila] = await db
      .insert(s.erpCredentials)
      .values({ workspaceId, provider, label, encryptedSecret: 'v1:gcm:cifrado-de-prueba', metadata: PRIVADO })
      .returning();
    return fila;
  }
  const guardadas = async (workspaceId: string) => {
    const { db, s } = await mods();
    return db.select().from(s.erpCredentials).where(eq(s.erpCredentials.workspaceId, workspaceId));
  };

  beforeEach(async () => {
    const { db, s } = await mods();
    [a, b] = (
      await db
        .insert(s.workspaces)
        .values([{ name: `erp-a-${randomUUID()}` }, { name: `erp-b-${randomUUID()}` }])
        .returning()
    ).map((w) => w.id);
    peticion.empresa = a;
  });

  // La base la comparten otras pruebas: no se dejan llaves que no descifran.
  afterEach(async () => {
    const { db, s } = await mods();
    for (const id of [a, b]) await db.delete(s.workspaces).where(eq(s.workspaces.id, id));
  });

  it('lista sólo las de la empresa y sólo los datos visibles', async () => {
    const siigo = await conectar(a, 'siigo');
    await conectar(a, 'odoo', 'Sede norte');
    await conectar(b, 'alegra');

    const res = await listar();
    expect(res.status).toBe(200);
    const texto = await res.text();
    const { connections } = JSON.parse(texto);
    expect(connections).toHaveLength(2);
    expect(connections).toContainEqual({
      id: siigo.id,
      provider: 'siigo',
      name: 'Siigo',
      label: 'siigo',
      connectedAt: siigo.createdAt.toISOString(),
      updatedAt: siigo.updatedAt.toISOString(),
    });
    for (const valor of [...Object.values(PRIVADO), 'cifrado-de-prueba']) expect(texto).not.toContain(valor);
  });

  it('sin conexiones devuelve la lista vacía', async () => {
    expect(await (await listar()).json()).toEqual({ connections: [] });
  });

  it('desconectar borra esa credencial y deja las demás', async () => {
    const siigo = await conectar(a, 'siigo');
    await conectar(a, 'odoo');
    const res = await desconectar({ id: siigo.id });
    expect(res.status).toBe(200);
    expect((await guardadas(a)).map((f) => f.provider)).toEqual(['odoo']);
    // Segunda vez: ya no existe.
    expect((await desconectar({ id: siigo.id })).status).toBe(404);
  });

  it('la de otra empresa responde igual que una inexistente y no se toca', async () => {
    const ajena = await conectar(b, 'siigo');
    const res = await desconectar({ id: ajena.id });
    const inexistente = await desconectar({ id: randomUUID() });
    expect([res.status, inexistente.status]).toEqual([404, 404]);
    expect(await res.json()).toEqual(await inexistente.json());
    expect(await guardadas(b)).toHaveLength(1);
  });

  it('los informes de la empresa se conservan', async () => {
    const { db, s } = await mods();
    const siigo = await conectar(a, 'siigo');
    await db.insert(s.reports).values({ workspaceId: a, kind: 'niif', data: { origen: 'siigo' } });
    expect((await desconectar({ id: siigo.id })).status).toBe(200);
    expect(await db.select().from(s.reports).where(eq(s.reports.workspaceId, a))).toHaveLength(1);
  });

  it('después de quitarla, leer datos pide conectar de nuevo', async () => {
    const siigo = await conectar(a, 'siigo');
    await desconectar({ id: siigo.id });
    const { POST } = await import('../sync/route');
    const res = await POST(
      new Request('http://localhost/api/erp/sync', {
        method: 'POST',
        body: JSON.stringify({ provider: 'siigo', syncType: 'trial_balance', period: '2026' }),
      }),
    );
    expect(res.status).toBe(404);
  });
});

describe('cuerpo de /api/erp/disconnect', () => {
  it.each([[null], [{}], [{ id: 'siigo' }]])('%j → 400', async (cuerpo) => {
    expect((await desconectar(cuerpo)).status).toBe(400);
  });
});
