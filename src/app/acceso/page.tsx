import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { COOKIE_PASE, paseValido } from '@/lib/acceso/pase';
import { cerraduraDeAcceso, estadoAcceso } from '@/lib/config/modo-sin-base';
import { FormularioAcceso } from './FormularioAcceso';

export const metadata: Metadata = {
  title: 'Entrar',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

/** Sólo rutas de esta aplicación: `//otro.sitio` y `/\otro.sitio` salen de ella. */
function destinoSeguro(next: string | string[] | undefined): string {
  if (typeof next !== 'string' || !/^\/(?![/\\])/.test(next) || /[\t\n\r\\]/.test(next)) return '/workspace';
  return next.startsWith('/acceso') ? '/workspace' : next;
}

export default async function AccesoPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const estado = estadoAcceso();
  if (estado === 'con_base') redirect('/login');
  if (estado === 'abierta') redirect('/workspace');

  const destino = destinoSeguro((await searchParams).next);
  const cerradura = cerraduraDeAcceso();
  if (cerradura && paseValido((await cookies()).get(COOKIE_PASE)?.value, cerradura)) redirect(destino);

  return <FormularioAcceso destino={destino} falta={cerradura ? null : estado === 'clave_corta' ? 'corta' : 'sin_clave'} />;
}
