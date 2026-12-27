import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error -- Next no publica tipos de su copia; es el mismo motor que evalúa `source`.
import { pathToRegexp } from 'next/dist/compiled/path-to-regexp';

vi.mock('workflow/next', () => ({ withWorkflow: (config: unknown) => config }));
import nextConfig from '../../next.config';

async function headersFor(path: string): Promise<Record<string, string>> {
  const config = nextConfig as unknown as { headers: () => Promise<Array<{ source: string; headers: Array<{ key: string; value: string }> }>> };
  const out: Record<string, string> = {};
  for (const rule of await config.headers()) {
    if (pathToRegexp(rule.source).test(path)) for (const h of rule.headers) out[h.key] = h.value;
  }
  return out;
}

describe('cabeceras de seguridad estáticas', () => {
  it('toda ruta aísla la ventana sin cortar los popups de OAuth', async () => {
    for (const path of ['/', '/login', '/api/auth/callback/google', '/workspace']) {
      expect((await headersFor(path))['Cross-Origin-Opener-Policy']).toBe('same-origin-allow-popups');
    }
  });

  it('CORP protege datos del tenant y no toca recursos públicos ni /api/v1', async () => {
    for (const path of ['/api/workspace', '/api/pyme/uploads/1/image', '/api/v10', '/workspace/pyme', '/admin/x']) {
      expect((await headersFor(path))['Cross-Origin-Resource-Policy'], path).toBe('same-origin');
    }
    for (const path of ['/logo-modern.png', '/icon.png', '/', '/api/v1/me', '/api/v1/trial-balances/x']) {
      expect((await headersFor(path))['Cross-Origin-Resource-Policy'], path).toBeUndefined();
    }
  });

  it('Permissions-Policy conserva el micrófono propio y niega lo que no se usa', async () => {
    const policy = (await headersFor('/'))['Permissions-Policy'];
    expect(policy).toContain('microphone=(self)');
    for (const f of ['camera', 'geolocation', 'payment', 'usb', 'display-capture']) {
      expect(policy).toContain(`${f}=()`);
    }
  });
});
