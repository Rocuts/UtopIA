// Llamadas del navegador a /api/privacidad. Sin estado ni textos de interfaz.

import type { CanalConsentimiento, EstadoConsentimiento } from './consentimiento';

const BASE = '/api/privacidad';

export class ErrorPrivacidad extends Error {
  constructor(
    readonly codigo: string,
    readonly cuerpo: Record<string, unknown> = {},
  ) {
    super(codigo);
  }
}

export async function pedir<T>(ruta: string, cuerpo?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${ruta}`, {
      cache: 'no-store',
      ...(cuerpo === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(cuerpo),
          }),
    });
  } catch {
    throw new ErrorPrivacidad('sin_conexion');
  }
  const datos = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ErrorPrivacidad(String(datos.error ?? res.status), datos);
  return datos as T;
}

export const versionVigente = async () => (await pedir<{ version: string }>('/politica')).version;

export const estadoAutorizacion = () => pedir<EstadoConsentimiento>('/autorizacion');

/** Registra la autorización que el titular acaba de marcar. Lanza si no quedó guardada. */
export async function autorizar(canal: CanalConsentimiento, versionMostrada: string): Promise<void> {
  await pedir('/autorizacion', { accion: 'otorgada', acepta: true, canal, versionMostrada });
}
