import 'server-only';
import { NextResponse } from 'next/server';

import { SolicitudError } from './solicitudes';

/** Datos personales: ni el navegador ni un intermediario deben guardarlos. */
export const SIN_CACHE = { 'Cache-Control': 'private, no-store' };

export function responder(cuerpo: unknown, status = 200): NextResponse {
  return NextResponse.json(cuerpo, { status, headers: SIN_CACHE });
}

/** La tabla aún no existe: el código se desplegó antes que su migración. */
function faltaMigracion(err: unknown): boolean {
  for (let e = err; e instanceof Error; e = e.cause) {
    if ((e as { code?: string }).code === '42P01') return true;
  }
  return false;
}

export function responderError(ruta: string, err: unknown): NextResponse {
  if (err instanceof SolicitudError) {
    return responder({ error: err.codigo, message: err.message }, err.status);
  }
  if (faltaMigracion(err)) {
    console.error(`[${ruta}] falta aplicar la migración 0024_privacidad`);
    return responder({ error: 'almacen_no_disponible' }, 503);
  }
  console.error(`[${ruta}]`, err instanceof Error ? err.message : 'error desconocido');
  return responder({ error: 'error_interno' }, 500);
}
