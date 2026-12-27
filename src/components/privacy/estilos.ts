/** Clases comunes a las pantallas públicas: privacidad, ingreso y administración. */
export const FOCO =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 focus-visible:ring-offset-2 focus-visible:ring-offset-n-0 rounded-sm';

export const ENLACE = `font-medium text-n-1000 underline decoration-n-500 underline-offset-4 hover:decoration-n-1000 transition-colors ${FOCO}`;

/** Enlace con el aspecto de `Button`, para lo que navega. */
const BOTON = `inline-flex h-12 items-center justify-center whitespace-nowrap px-6 text-md font-semibold transition-colors ${FOCO} rounded-md`;
export const ENLACE_PRIMARIO = `${BOTON} bg-n-900 text-n-0 hover:bg-n-1000`;
export const ENLACE_SECUNDARIO = `${BOTON} border border-n-500 text-n-1000 hover:border-n-1000`;

export const ETIQUETA = 'block text-sm font-medium text-n-1000';
export const CAMPO =
  'w-full rounded-md border border-n-500 bg-n-0 px-3 text-md text-n-1000 placeholder:text-n-600 focus-visible:border-n-1000 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-gold-500';
