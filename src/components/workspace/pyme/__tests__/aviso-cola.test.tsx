// El aviso de la cola nunca dice que todo está enviado si no pudo leerla, ni
// que está enviando cuando no lo está.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/context/LanguageContext', () => ({ useLanguage: () => ({ language: 'es' }) }));

import type { SyncStatus } from '@/hooks/pyme/useSyncStatus';
import { AvisoCola, textoCola } from '../AvisoCola';

const base: SyncStatus = {
  isOnline: true,
  readable: true,
  pending: 0,
  rejected: [],
  syncing: false,
  retry: async () => {},
};
const html = (s: Partial<SyncStatus>) => renderToStaticMarkup(<AvisoCola {...base} {...s} />);

describe('AvisoCola', () => {
  it('no muestra nada con la cola vacía y conexión', () => {
    expect(html({})).toBe('');
  });

  it('avisa si no se pudo leer la cola', () => {
    expect(textoCola({ ...base, readable: false }, 'es')).toContain('No pudimos leer');
    expect(textoCola({ ...base, readable: false }, 'en')).toContain('could not read');
  });

  it('dice «Enviando» sólo mientras envía', () => {
    expect(textoCola({ ...base, pending: 2, syncing: true }, 'es')).toBe('Enviando 2 anotaciones a su libro.');
    for (const s of [{ isOnline: true }, { isOnline: false }]) {
      const texto = textoCola({ ...base, ...s, pending: 1 }, 'es');
      expect(texto).toContain('1 anotación');
      expect(texto).toContain('sin enviar');
      expect(texto).not.toContain('Enviando');
    }
  });

  it('lista lo que el servidor no aceptó', () => {
    const h = html({
      rejected: [
        {
          localId: 1,
          bookId: 'b',
          description: 'Arriendo',
          kind: 'egreso',
          amount: 900000,
          entryDate: '2026-12-20',
          synced: false,
          rejected: true,
          createdAt: '',
        },
      ],
    });
    expect(h).toContain('no aceptó');
    expect(h).toContain('Arriendo: $900.000');
    expect(h).toContain('Intentar de nuevo');
  });
});
