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

/** Pantalla de estado a página completa dentro del shell del workspace. */
export function StatusScreen({ title, body, homeLabel, action, detail, role }: StatusScreenProps) {
  return (
    <div className="mx-auto flex min-h-full max-w-xl flex-col justify-center gap-4 px-6 py-16">
      <div role={role}>
        <h1 className="font-serif-elite text-3xl leading-tight text-n-1000">{title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-n-700">{body}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {action}
        <Link
          href="/workspace"
          prefetch={false}
          className="inline-flex h-10 items-center rounded-lg border border-n-300 px-4 text-sm font-medium text-n-800 transition-colors hover:bg-n-100 hover:text-n-1000"
        >
          {homeLabel}
        </Link>
      </div>
      {detail}
    </div>
  );
}
