import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { navVisible } from '@/components/workspace/shell/nav-map';
import { isAuthConfigured } from '@/lib/auth/enabled';
import { getDb } from '@/lib/db/client';
import { getCurrentWorkspaceId, requireWorkspace } from '@/lib/db/workspace';
import { searchDocuments } from '@/lib/rag/vectorstore';
import { ModoSinBaseError } from '../modo-sin-base';

beforeEach(() => {
  vi.stubEnv('UTOPIA_CLAVE_ACCESO', 'clave-de-prueba-larga');
  vi.stubEnv('DATABASE_URL', 'postgres://vieja:x@127.0.0.1:1/borrada');
  vi.stubEnv('BETTER_AUTH_SECRET', 'x'.repeat(40));
});
afterEach(() => vi.unstubAllEnvs());

describe('modo sin base', () => {
  it('no abre conexiones ni pide sesión, aunque queden las variables viejas', async () => {
    expect(() => getDb()).toThrow(ModoSinBaseError);
    expect(isAuthConfigured()).toBe(false);
    expect(await getCurrentWorkspaceId()).toBeNull();
    expect(await requireWorkspace()).toBeNull();
  });

  it('el menú pierde sólo lo que necesita base', () => {
    const ocultas = navVisible(false).filter((s) => !navVisible(true).includes(s)).map((s) => s.href);
    expect(ocultas).toEqual([
      '/workspace/comando',
      '/workspace/contabilidad',
      '/workspace/pyme',
      '/workspace/alertas',
      '/workspace/contexto',
    ]);
  });

  it('el asistente encuentra el texto vigente en los archivos', async () => {
    const res = await searchDocuments('Art. 240 E.T. tarifa', 3);
    const primero = res.split('\n\n---\n\n')[0];
    expect(primero).toMatch(/^\[Resultado 1 — Fuente: estatuto_tributario_completo\.md/);
    expect(primero).toContain('Ley 2277 de 2022');
    expect(primero).toMatch(/35\s*%/);
  }, 30_000);

  it('el despliegue lleva los archivos de normas', () => {
    expect(readFileSync('.vercelignore', 'utf8')).not.toMatch(/tax_docs/);
    expect(readFileSync('next.config.ts', 'utf8')).toMatch(/'\/api\/chat': \['\.\/src\/data\/tax_docs/);
  });

  it('los documentos subidos no se buscan: no se guardaron', async () => {
    expect(await searchDocuments('balance', 3, { docType: 'user_upload' })).not.toContain('[Resultado');
  });
});
