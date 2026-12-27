/** Textos de las pantallas de error y de ruta inexistente del workspace. */
export const STATUS_MESSAGES = {
  es: {
    errorTitle: 'No pudimos mostrar esta sección',
    errorBody:
      'Ocurrió un error al cargarla. El resto del workspace sigue disponible y sus conversaciones guardadas no se modifican.',
    retry: 'Reintentar',
    home: 'Ir al inicio del workspace',
    reference: 'Referencia para soporte:',
    notFoundTitle: 'Esta página no existe',
    notFoundBody: 'El enlace puede estar incompleto o la sección cambió de lugar.',
  },
  en: {
    errorTitle: 'We could not display this section',
    errorBody:
      'It failed to load. The rest of the workspace is still available and your saved conversations are unchanged.',
    retry: 'Try again',
    home: 'Go to the workspace home',
    reference: 'Support reference:',
    notFoundTitle: 'This page does not exist',
    notFoundBody: 'The link may be incomplete, or the section has moved.',
  },
} as const;
