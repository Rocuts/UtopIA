'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

interface StatusScreenProps {
  title: string;
  body: string;
  homeLabel: string;
  /** Acción principal, antes del enlace al inicio. */
  action?: ReactNode;
  detail?: ReactNode;
  /** `alert` cuando aparece sola (un fallo); una ruta inexistente no interrumpe. */
  role?: 'alert';
}

/** Pantalla de error o de ruta inexistente, dentro de la aplicación. */
export function StatusScreen({ title, body, homeLabel, action, detail, role }: StatusScreenProps) {
  return (
    <div className="mx-auto max-w-[1240px] px-5 pt-8 pb-20 md:px-9">
      <div role={role}>
        <h1 className="font-heading text-3xl leading-display text-n-1000 md:text-4xl">{title}</h1>
        <p className="mt-2 max-w-2xl text-md leading-body text-n-700">{body}</p>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        {action}
        <Link
          href="/workspace"
          prefetch={false}
          className="inline-flex h-10 items-center rounded-md border border-n-400 bg-n-0 px-4 text-sm font-semibold text-n-1000 transition-colors hover:border-n-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 focus-visible:ring-offset-2 focus-visible:ring-offset-n-0"
        >
          {homeLabel}
        </Link>
      </div>
      {detail && <div className="mt-6">{detail}</div>}
    </div>
  );
}
