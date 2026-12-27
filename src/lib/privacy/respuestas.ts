import 'server-only';
import { NextResponse } from 'next/server';

import { SolicitudError } from './solicitudes';

/** Datos personales: ni el navegador ni un intermediario deben guardarlos. */
export const SIN_CACHE = { 'Cache-Control': 'private, no-store' };

export function responder(cuerpo: unknown, status = 200): NextResponse {
  return NextResponse.json(cuerpo, { status, headers: SIN_CACHE });
}

export function responderError(ruta: string, err: unknown): NextResponse {
  if (err instanceof SolicitudError) {
    return responder({ error: err.codigo, message: err.message }, err.status);
  }
  console.error(`[${ruta}]`, err instanceof Error ? err.message : 'error desconocido');
  return responder({ error: 'error_interno' }, 500);
}
