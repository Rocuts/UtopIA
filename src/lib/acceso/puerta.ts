import {
  bajoRuta,
  cerraduraDeAcceso,
  estadoAcceso,
  PANTALLAS_CON_BASE,
  type EntornoModo,
} from '@/lib/config/modo-sin-base';
import { paseValido } from './pase';

/**
 * Puerta del modo sin base. La consulta el proxy antes que cualquier otra cosa.
 * Se cierra por defecto: sólo pasa sin clave lo que está en `ABIERTAS`.
 */
export type Decision =
  | { tipo: 'pasar' }
  | { tipo: 'ir'; a: string }
  | { tipo: 'responder'; status: number; cuerpo: Record<string, unknown> };

const PASAR: Decision = { tipo: 'pasar' };

/** Páginas públicas: presentación, política de datos y archivos para buscadores. */
const ABIERTAS = new Set(['/', '/acceso', '/privacidad', '/robots.txt', '/sitemap.xml', '/icon.png', '/opengraph-image']);

const DE_CUENTAS = ['/login', '/signup', '/forgot-password', '/reset-password'];

/** Páginas que consultan o administran lo guardado. */
const PAGINAS_CON_BASE = [...PANTALLAS_CON_BASE, '/admin', '/verificar', '/avisos'];

/** Rutas que sólo leen o escriben la base: sin ella no tienen nada que responder. */
const RUTAS_CON_BASE = [
  '/api/accounting',
  '/api/admin',
  '/api/erp',
  '/api/notifications',
  '/api/privacidad',
  '/api/pyme',
  '/api/repair-session',
  '/api/sentinel',
  '/api/v1',
  '/api/verdad/dictamenes/solicitud',
  '/api/verificar',
  '/api/workspace',
];

export function decidirEntrada(
  peticion: { ruta: string; busqueda?: string; metodo: string; pase: string | undefined },
  env: EntornoModo = process.env,
  ahora = Date.now(),
): Decision {
  const estado = estadoAcceso(env);
  if (estado === 'con_base' || estado === 'abierta') return PASAR;

  const { ruta, busqueda = '', metodo, pase } = peticion;
  const esApi = ruta === '/api' || ruta.startsWith('/api/');

  if (ruta === '/api/acceso') return PASAR;
  if (ABIERTAS.has(ruta)) {
    // Un POST a una página puede invocar una acción del servidor: ésas piden pase.
    if (metodo === 'GET' || metodo === 'HEAD') return PASAR;
    return { tipo: 'responder', status: 405, cuerpo: { error: 'method_not_allowed' } };
  }
  // Las tareas programadas mantienen datos que aquí no existen: se dan por hechas.
  if (bajoRuta(ruta, ['/api/cron'])) {
    return { tipo: 'responder', status: 200, cuerpo: { omitida: 'sin_base' } };
  }
  if (bajoRuta(ruta, RUTAS_CON_BASE)) {
    return {
      tipo: 'responder',
      status: 503,
      cuerpo: { error: 'sin_base', message: 'Esta función necesita la base de datos y está apagada en la versión de pruebas.' },
    };
  }
  if (bajoRuta(ruta, DE_CUENTAS)) return { tipo: 'ir', a: '/acceso' };

  const cerradura = cerraduraDeAcceso(env);
  if (!cerradura || !paseValido(pase, cerradura, ahora)) {
    if (esApi) return { tipo: 'responder', status: 401, cuerpo: { error: 'Unauthorized' } };
    return { tipo: 'ir', a: `/acceso?next=${encodeURIComponent(ruta + busqueda)}` };
  }
  if (bajoRuta(ruta, PAGINAS_CON_BASE)) return { tipo: 'ir', a: '/workspace' };
  return PASAR;
}
