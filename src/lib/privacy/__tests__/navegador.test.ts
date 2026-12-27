import { describe, expect, it } from 'vitest';

import { leerDatosNavegador, limpiarNavegador, unirExportacion } from '../navegador';

function almacen(inicial: Record<string, string>): Storage {
  const m = new Map(Object.entries(inicial));
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
  };
}

const contenido = {
  utopia_conversations: '[{"id":"c1"}]',
  utopia_erp_connections: 'Y3JlZGVuY2lhbGVz',
  'utopia.chatSidebar.activeConvId': 'c1',
  'utopia-theme': 'light',
  language: 'es',
  ajena: 'x',
};

describe('datos del navegador', () => {
  it('exporta las conversaciones y nunca las conexiones de ERP', () => {
    const datos = leerDatosNavegador(almacen(contenido));
    expect(datos).toEqual({ conversaciones: [{ id: 'c1' }] });
    expect(JSON.stringify(datos)).not.toContain('Y3JlZGVuY2lhbGVz');
  });

  it('al suprimir borra también las conexiones de ERP y deja las preferencias', () => {
    const a = almacen(contenido);
    expect(limpiarNavegador(a)).toBe(3);
    expect(a.getItem('utopia_erp_connections')).toBeNull();
    expect(a.getItem('utopia-theme')).toBe('light');
    expect(a.getItem('ajena')).toBe('x');
  });

  it('une ambos orígenes y rechaza una descarga cortada', () => {
    expect(JSON.parse(unirExportacion('{"datos":{},"completo":true}', { a: 1 }))).toEqual({
      datos: {}, completo: true, navegador: { a: 1 },
    });
    expect(() => unirExportacion('{"datos":{', {})).toThrow('exportacion_incompleta');
  });
});
