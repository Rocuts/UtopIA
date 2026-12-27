import { describe, expect, it } from 'vitest';
import {
  ERP_CONNECTIONS_KEY,
  loadConnections,
  quedoGuardada,
  saveConnections,
  type StoredConnection,
} from '../erp-connections';

const CAMPOS = [
  'credentials', 'apiKey', 'apiToken', 'username', 'password', 'baseUrl', 'accessToken',
  'refreshToken', 'clientId', 'clientSecret', 'tenantId', 'databaseName',
];

function almacen(inicial?: unknown) {
  const m = new Map<string, string>();
  if (inicial !== undefined) {
    m.set(ERP_CONNECTIONS_KEY, btoa(encodeURIComponent(JSON.stringify(inicial))));
  }
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    texto: () => decodeURIComponent(atob(m.get(ERP_CONNECTIONS_KEY) ?? '')),
  };
}

const conCredenciales = {
  provider: 'alegra',
  credentials: { username: 'usuario@ejemplo.test', apiToken: 'valor-de-prueba' },
  connectedAt: '2026-01-02T00:00:00.000Z',
  lastSync: '2026-01-03T00:00:00.000Z',
  companyName: 'usuario@ejemplo.test',
};

describe('conexiones ERP guardadas en el navegador', () => {
  it('lo escrito no contiene campos de credenciales, aunque se los pasen', () => {
    const a = almacen();
    saveConnections(a, [
      { ...conCredenciales, apiKey: 'valor-de-prueba' } as unknown as StoredConnection,
    ]);
    const texto = a.texto();
    for (const campo of CAMPOS) expect(texto).not.toContain(`"${campo}"`);
    expect(texto).not.toContain('valor-de-prueba');
    expect(texto).not.toContain('usuario@ejemplo.test');
  });

  it('al leer una entrada anterior la reescribe sin credenciales y conserva lo demás', () => {
    const a = almacen([conCredenciales]);
    expect(loadConnections(a)).toEqual([
      {
        provider: 'alegra',
        connectedAt: conCredenciales.connectedAt,
        lastSync: conCredenciales.lastSync,
        companyName: 'Alegra',
      },
    ]);
    expect(a.texto()).not.toContain('credentials');
    expect(a.texto()).not.toContain('valor-de-prueba');
  });

  it('sólo da por conectada la que el servidor guardó', () => {
    expect(quedoGuardada(true, { success: true, credentialId: 'c-1' })).toBe(true);
    expect(quedoGuardada(true, { success: true })).toBe(false);
    expect(quedoGuardada(false, { error: 'Authentication required.' })).toBe(false);
    expect(quedoGuardada(true, null)).toBe(false);
  });
});
