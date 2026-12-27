/**
 * Aviso de contenido generado con IA, para el pie de informes y chats.
 *
 * No sustituye la revisión profesional ni la insinúa: dice qué es y qué hacer.
 * Referencia: Circular Externa SIC 002 de 2024 (información al titular sobre el
 * uso de IA). Texto propio, fuera de dictionaries.ts.
 */
export function AvisoIA({ idioma }: { idioma: 'es' | 'en' }) {
  return (
    <p role="note" lang={idioma} className="px-1 py-2 text-xs leading-snug text-n-700">
      {idioma === 'es'
        ? 'Contenido generado con inteligencia artificial. Puede contener errores: un contador público debe revisarlo antes de usarlo.'
        : 'Content generated with artificial intelligence. It may contain errors: a certified public accountant must review it before use.'}
    </p>
  );
}
