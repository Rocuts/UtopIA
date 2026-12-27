import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { COOKIE_PASE, paseValido } from '@/lib/acceso/pase';
import { DELETE, POST } from '../route';

const CLAVE = 'clave-de-prueba-larga';
const enviar = (cuerpo: unknown) =>
  POST(new Request('http://x/api/acceso', { method: 'POST', body: JSON.stringify(cuerpo) }));

beforeEach(() => vi.stubEnv('UTOPIA_CLAVE_ACCESO', CLAVE));
afterEach(() => vi.unstubAllEnvs());

describe('/api/acceso', () => {
  it('entrega un pase que el navegador no puede leer', async () => {
    const res = await enviar({ clave: CLAVE });
    expect(res.status).toBe(200);
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).not.toContain(CLAVE);
    expect(paseValido(cookie.split(';')[0].slice(COOKIE_PASE.length + 1), { clave: CLAVE })).toBe(true);
  });

  it('rechaza otra clave y cuerpos mal formados', async () => {
    for (const cuerpo of [{ clave: 'otra' }, {}, null]) {
      const res = await enviar(cuerpo);
      expect(res.status).toBe(401);
      expect(res.headers.get('set-cookie')).toBeNull();
    }
  });

  it('no existe con base de datos y avisa si falta configurar la clave', async () => {
    vi.stubEnv('UTOPIA_CLAVE_ACCESO', '');
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    expect((await enviar({ clave: '' })).status).toBe(404);
    vi.stubEnv('UTOPIA_CLAVE_ACCESO', 'corta');
    expect(await (await enviar({ clave: 'corta' })).json()).toEqual({ error: 'clave_corta' });
  });

  it('salir borra el pase', async () => {
    expect((await DELETE()).headers.get('set-cookie')).toMatch(/Max-Age=0/i);
  });
});
