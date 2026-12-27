'use client';

import { useId, type ReactNode } from 'react';

/** Bloque de una sección de ajustes: título, una frase y su formulario. */
export function Section({ title, desc, children }: { title: string; desc?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="border-t border-n-200 py-8 first:border-t-0 first:pt-0">
      <h2 id={id} className="font-heading text-xl text-n-1000">
        {title}
      </h2>
      {desc && <p className="mt-1 max-w-[62ch] text-sm leading-body text-n-700">{desc}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** Opciones excluyentes con su etiqueta a la vista. */
export function RadioGroup<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-medium text-n-700">{legend}</legend>
      <div className="flex flex-wrap gap-x-6">
        {options.map((o) => (
          <label key={o.value} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-n-1000">
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="h-4 w-4 accent-gold-600"
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Pares dato y valor en renglones. */
export function DataRows({ rows }: { rows: readonly { key: string; label: ReactNode; detail?: ReactNode; value: ReactNode }[] }) {
  return (
    <dl className="max-w-2xl border-t border-n-200 text-sm">
      {rows.map((r) => (
        <div key={r.key} className="flex items-start justify-between gap-6 border-b border-n-200 py-2.5">
          <dt className="min-w-0 text-n-1000">
            {r.label}
            {r.detail && <span className="mt-0.5 block text-n-700">{r.detail}</span>}
          </dt>
          <dd className="shrink-0 text-right tabular-nums text-n-1000">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}
