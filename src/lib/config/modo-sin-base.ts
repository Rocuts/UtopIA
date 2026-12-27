// ---------------------------------------------------------------------------
// Modo de pruebas sin base de datos.
//
// Lo enciende la clave de entrada: la variable UTOPIA_CLAVE_ACCESO o, si falta,
// la huella de una clave que next.config.ts fija al compilar en Vercel. Con ella la aplicación
// no abre ninguna conexión (aunque haya quedado una DATABASE_URL vieja en el
// despliegue), las cuentas de usuario se apagan y se entra con esa clave. Las
// secciones que sólo existen si se guarda algo en el servidor se ocultan.
//
// Para volver a trabajar con base: crearla, correr `npm run db:actualizar` y
// quitar la variable y la huella. Guía: docs/MODO_SIN_BASE.md
//
// Módulo puro: lo importan el proxy, el servidor y la interfaz.
// ---------------------------------------------------------------------------

export type EntornoModo = Readonly<Record<string, string | undefined>>;

/** Una clave corta se adivina probando: no se acepta como puerta. */
export const LARGO_MINIMO_CLAVE = 12;

function clave(env: EntornoModo): string {
  return env.UTOPIA_CLAVE_ACCESO?.trim() ?? '';
}

/** Escrita completa para que la compilación la sustituya por su valor. */
function huella(env: EntornoModo): string {
  return env.UTOPIA_HUELLA_CLAVE || process.env.UTOPIA_HUELLA_CLAVE || '';
}

export function esModoSinBase(env: EntornoModo = process.env): boolean {
  return clave(env) !== '' || huella(env) !== '';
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
  if (clave(env)) return clave(env).length >= LARGO_MINIMO_CLAVE ? 'con_clave' : 'clave_corta';
  if (huella(env)) return 'con_clave';
  if (env.DATABASE_URL) return 'con_base';
  return env.NODE_ENV === 'production' ? 'sin_clave' : 'abierta';
}

/** Con qué se comprueba la clave: ella misma, o sólo su huella. */
export type Cerradura = { clave: string } | { huella: string };

export function cerraduraDeAcceso(env: EntornoModo = process.env): Cerradura | null {
  if (estadoAcceso(env) !== 'con_clave') return null;
  return clave(env) ? { clave: clave(env) } : { huella: huella(env) };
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
    super('La aplicación está en modo de pruebas sin base de datos.');
    this.name = 'ModoSinBaseError';
  }
}
