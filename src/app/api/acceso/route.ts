import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { claveCorrecta, COOKIE_PASE, crearPase, DURACION_PASE_S } from '@/lib/acceso/pase';
import { claveDeAcceso, estadoAcceso } from '@/lib/config/modo-sin-base';

/** Entrada con clave del modo sin base. El proxy limita los intentos por minuto. */
const cuerpo = z.object({ clave: z.string().min(1).max(200) });

const opciones = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
} as const;

const ESPERA_TRAS_FALLO_MS = 600;

export async function POST(req: Request) {
  const clave = claveDeAcceso();
  if (!clave) {
    const estado = estadoAcceso();
    const pendiente = estado === 'sin_clave' || estado === 'clave_corta';
    return NextResponse.json({ error: pendiente ? estado : 'not_found' }, { status: pendiente ? 503 : 404 });
  }
  const leido = cuerpo.safeParse(await req.json().catch(() => null));
  if (!leido.success || !claveCorrecta(leido.data.clave, clave)) {
    await new Promise((r) => setTimeout(r, ESPERA_TRAS_FALLO_MS));
    return NextResponse.json({ error: 'clave_incorrecta' }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_PASE, crearPase(clave), { ...opciones, maxAge: DURACION_PASE_S });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_PASE, '', { ...opciones, maxAge: 0 });
  return res;
}
