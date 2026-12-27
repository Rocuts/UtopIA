// Sin base de datos: la puerta de las rutas de privacidad falla cerrada.
// El comportamiento completo está en privacidad.db.test.ts.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => ({ value: '11111111-1111-4111-8111-111111111111' }), set: () => {} }),
}));
vi.mock('@/lib/auth/config', () => ({ auth: { api: { getSession: async () => null } } }));
vi.mock('@/lib/db/client', () => ({
  getDb: () => {
    throw new Error('sin sesión no se debe tocar la base');
  },
}));

const post = () => new Request('http://localhost/x', { method: 'POST', body: '{}' });

describe('privacidad con auth activa y sin sesión', () => {
  const previo = process.env.BETTER_AUTH_SECRET;
  beforeAll(() => {
    process.env.BETTER_AUTH_SECRET = 'x'.repeat(40);
  });
  afterAll(() => {
    if (previo === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = previo;
  });

  it.each([
    ['autorizacion GET', async () => (await import('../autorizacion/route')).GET()],
    ['autorizacion POST', async () => (await import('../autorizacion/route')).POST(post())],
    ['exportar GET', async () => (await import('../exportar/route')).GET()],
    ['solicitudes GET', async () => (await import('../solicitudes/route')).GET()],
    ['solicitudes POST', async () => (await import('../solicitudes/route')).POST(post())],
    ['supresion GET', async () => (await import('../supresion/route')).GET()],
    ['supresion POST', async () => (await import('../supresion/route')).POST(post())],
    ['ejecutar POST', async () => (await import('../supresion/ejecutar/route')).POST(post())],
  ])('%s → 401', async (_nombre, llamar) => {
    expect((await llamar()).status).toBe(401);
  });
});
