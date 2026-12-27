// ---------------------------------------------------------------------------
// Modo de pruebas sin base de datos.
//
// Lo enciende UNA variable: UTOPIA_CLAVE_ACCESO. Con ella puesta la aplicación
// no abre ninguna conexión (aunque haya quedado una DATABASE_URL vieja en el
// despliegue), las cuentas de usuario se apagan y se entra con esa clave. Las
// secciones que sólo existen si se guarda algo en el servidor se ocultan.
//
// Para volver a trabajar con base: crearla, correr `npm run db:actualizar` y
// quitar la variable. Guía: docs/MODO_SIN_BASE.md
//
// Módulo puro: lo importan el proxy, el servidor y la interfaz.
// ---------------------------------------------------------------------------

export type EntornoModo = Readonly<Record<string, string | undefined>>;

/** Una clave corta se adivina probando: no se acepta como puerta. */
export const LARGO_MINIMO_CLAVE = 12;

function clave(env: EntornoModo): string {
  return env.UTOPIA_CLAVE_ACCESO?.trim() ?? '';
}

export function esModoSinBase(env: EntornoModo = process.env): boolean {
  return clave(env) !== '';
}

/** ¿Hay una base de datos que se pueda usar? */
export function hayBase(env: EntornoModo = process.env): boolean {
  return !esModoSinBase(env) && Boolean(env.DATABASE_URL);
}

/**
 *   con_base     la aplicación completa; la puerta es la de siempre.
 *   abierta      desarrollo local sin base ni clave: no se pide nada.
 *   con_clave    modo sin base, se entra con la clave.
 *   clave_corta  la clave no llega al mínimo: no entra nadie.
 *   sin_clave    producción sin base ni clave. Sin base no hay usuarios, así que
 *                cualquiera con el enlace gastaría el saldo de IA: no entra nadie.
 */
export type EstadoAcceso = 'con_base' | 'abierta' | 'con_clave' | 'clave_corta' | 'sin_clave';

export function estadoAcceso(env: EntornoModo = process.env): EstadoAcceso {
  if (esModoSinBase(env)) {
    return clave(env).length >= LARGO_MINIMO_CLAVE ? 'con_clave' : 'clave_corta';
  }
  if (env.DATABASE_URL) return 'con_base';
  return env.NODE_ENV === 'production' ? 'sin_clave' : 'abierta';
}

export function claveDeAcceso(env: EntornoModo = process.env): string | null {
  return estadoAcceso(env) === 'con_clave' ? clave(env) : null;
}

/** Pantallas que sólo muestran lo guardado en la base. */
export const PANTALLAS_CON_BASE: readonly string[] = [
  '/workspace/comando',
  '/workspace/contabilidad',
  '/workspace/pyme',
  '/workspace/alertas',
  '/workspace/contexto',
];

export function bajoRuta(pathname: string, rutas: readonly string[]): boolean {
  return rutas.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}

export class ModoSinBaseError extends Error {
  constructor() {
    super('La aplicación está en modo de pruebas sin base de datos (UTOPIA_CLAVE_ACCESO).');
    this.name = 'ModoSinBaseError';
  }
}
