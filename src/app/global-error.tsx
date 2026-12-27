'use client';

import { useEffect } from 'react';

/**
 * Último recurso: falló el layout raíz, así que no hay estilos, tema ni idioma.
 * Por eso trae su propio documento, estilos en línea y el texto en los dos idiomas.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="es-CO">
      <body style={{ margin: 0, fontFamily: 'system-ui, sans-serif', background: '#fff', color: '#1a1a1a' }}>
        <title>Error · 1+1</title>
        <main role="alert" style={{ maxWidth: 520, margin: '0 auto', padding: '96px 24px' }}>
          <h1 style={{ fontSize: 28, lineHeight: 1.2 }}>No pudimos cargar la aplicación</h1>
          <p style={{ lineHeight: 1.6 }}>Inténtelo de nuevo. Si continúa, vuelva en unos minutos.</p>
          <p lang="en" style={{ lineHeight: 1.6 }}>
            We could not load the application. Please try again.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ height: 44, padding: '0 20px', borderRadius: 8, border: 0, background: '#1a1a1a', color: '#fff', fontSize: 15, cursor: 'pointer' }}
          >
            Reintentar · Try again
          </button>
        </main>
      </body>
    </html>
  );
}
