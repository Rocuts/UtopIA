/** Textos de las pantallas de error y de ruta inexistente. */
export const STATUS_MESSAGES = {
  es: {
    errorTitle: 'No se pudo mostrar esta pantalla',
    errorBody:
      'Hubo un error al cargarla. Las demás pantallas siguen disponibles y sus conversaciones guardadas no cambiaron.',
    retry: 'Volver a intentar',
    home: 'Ir al inicio',
    reference: 'Referencia para soporte:',
    notFoundTitle: 'Esta página no existe',
    notFoundBody: 'El enlace puede estar incompleto o la pantalla cambió de lugar. Búsquela en el menú o vuelva al inicio.',
  },
  en: {
    errorTitle: 'This screen could not be displayed',
    errorBody:
      'It failed to load. The other screens are still available and your saved conversations are unchanged.',
    retry: 'Try again',
    home: 'Go to the home page',
    reference: 'Support reference:',
    notFoundTitle: 'This page does not exist',
    notFoundBody: 'The link may be incomplete, or the screen has moved. Look for it in the menu or go back home.',
  },
} as const;
