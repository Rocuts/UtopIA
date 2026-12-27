'use client';

/**
 * Piezas de las pantallas de nómina. Colores, letra y tabla salen de los tokens
 * de globals.css (escala n-* y `.tabla`), así que siguen el tema claro u oscuro.
 */
import { useId, type ReactNode } from 'react';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { CAMPO, ETIQUETA } from '@/components/workspace/pyme/ui';
import { formatPesosInteger } from '@/lib/format/cop';
import { formatCOP } from '../data/calc';

export function Pantalla({ titulo, bajada, children }: { titulo: string; bajada: string; children: ReactNode }) {
  return (
    <div className="space-y-9">
      <SectionHeader titleAs="h1" title={titulo} subtitle={bajada} />
      {children}
    </div>
  );
}

/** Un título y sus filas de cifras. */
export function Cuadro({ titulo, bajada, children }: { titulo: string; bajada?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="font-heading text-xl text-n-1000">{titulo}</h2>
      {bajada && <p className="mt-1 text-md text-n-700">{bajada}</p>}
      <table className="tabla mt-2">
        <tbody className="text-md">{children}</tbody>
      </table>
    </section>
  );
}

/** `valor` en pesos, texto ya formateado, o null cuando no hay norma (N/D). */
export function Fila({
  rotulo,
  nota,
  valor,
  total = false,
}: {
  rotulo: string;
  nota?: string;
  valor: number | string | null;
  total?: boolean;
}) {
  return (
    <tr className={total ? 'total' : undefined}>
      <th scope="row">
        {rotulo}
        {nota && <span className="mt-0.5 block text-sm font-normal text-n-700">{nota}</span>}
      </th>
      <td className="cifra">{valor === null ? 'N/D' : typeof valor === 'number' ? formatCOP(valor) : valor}</td>
    </tr>
  );
}

export function Formulario({ children }: { children: ReactNode }) {
  return <div className="grid gap-5 sm:grid-cols-2">{children}</div>;
}

export function Campo({
  rotulo,
  ayuda,
  children,
}: {
  rotulo: string;
  ayuda?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={ETIQUETA}>{rotulo}</label>
      {children(id)}
      {ayuda && <p className="mt-1.5 text-sm text-n-700">{ayuda}</p>}
    </div>
  );
}

export function CampoNumero({
  rotulo,
  ayuda,
  valor,
  onChange,
}: {
  rotulo: string;
  ayuda?: string;
  valor: number;
  onChange: (v: number) => void;
}) {
  return (
    <Campo rotulo={rotulo} ayuda={ayuda}>
      {(id) => (
        <input
          id={id}
          type="text"
          inputMode="numeric"
          value={formatPesosInteger(valor)}
          onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '').slice(0, 12)))}
          className={`${CAMPO} tabular-nums`}
        />
      )}
    </Campo>
  );
}
