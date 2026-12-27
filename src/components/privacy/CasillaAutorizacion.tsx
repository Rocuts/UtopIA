'use client';

import Link from 'next/link';

import { ENLACE } from './estilos';

/**
 * Casilla de autorización del tratamiento de datos (Ley 1581 de 2012, art. 9).
 *
 * Va siempre sin marcar al inicio y separada de cualquier otra aceptación: la
 * autorización debe ser previa, expresa e informada.
 */
export function CasillaAutorizacion({
  id,
  marcada,
  onCambio,
  idioma = 'es',
}: {
  id: string;
  marcada: boolean;
  onCambio: (marcada: boolean) => void;
  idioma?: 'es' | 'en';
}) {
  const es = idioma === 'es';
  return (
    <div className="flex items-start gap-2.5">
      <input
        id={id}
        type="checkbox"
        required
        checked={marcada}
        onChange={(e) => onCambio(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-gold-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 focus-visible:ring-offset-2 focus-visible:ring-offset-n-0"
      />
      <label htmlFor={id} className="text-sm leading-snug text-n-800 cursor-pointer">
        {es ? 'Autorizo el tratamiento de mis datos personales según la ' : 'I authorise the processing of my personal data under the '}
        <Link href="/privacidad" target="_blank" className={ENLACE}>
          {es ? 'política de tratamiento de datos' : 'data processing policy'}
          <span className="sr-only">{es ? ' (se abre en otra pestaña)' : ' (opens in a new tab)'}</span>
        </Link>
        .
      </label>
    </div>
  );
}
