'use client';

/** Mis libros (/workspace/pyme/libros): lista y creación de libros. */
import Link from 'next/link';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLanguage } from '@/context/LanguageContext';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { PymeSubpageShell } from './PymeSubpageShell';
import { CAMPO, Cargando, ErrorDeCarga, ETIQUETA, ENLACE_SUELTO, fechaCivil } from './ui';
import type { PymeBook } from './types';

const CURRENCIES = ['COP', 'USD', 'EUR', 'MXN', 'PEN'] as const;

async function fetchBooks(signal: AbortSignal): Promise<PymeBook[]> {
  const res = await fetch('/api/pyme/books', { signal });
  const json = (await res.json()) as { ok: boolean; books?: PymeBook[] };
  if (!res.ok || !json.ok || !json.books) throw new Error('load_failed');
  return json.books;
}

export function MisLibrosView() {
  const { t, language } = useLanguage();
  const tt = t.pyme.landing;
  const { data: books, loading, error, reload, setData } = useAsyncResource(fetchBooks);
  const [creando, setCreando] = useState(false);

  const listo = !loading && error === null && !!books;
  const vacio = listo && books.length === 0;

  return (
    <PymeSubpageShell>
      <SectionHeader
        titleAs="h1"
        title={tt.title}
        subtitle={vacio ? tt.empty : tt.subtitle}
        actions={
          listo && !vacio && !creando ? (
            <Button size="lg" onClick={() => setCreando(true)}>
              {tt.create_book}
            </Button>
          ) : undefined
        }
      />

      {listo && (creando || vacio) && (
        <CreateBookForm
          onCancel={vacio ? undefined : () => setCreando(false)}
          onCreated={(b) => {
            setData((prev) => [b, ...(prev ?? [])]);
            setCreando(false);
          }}
        />
      )}

      {loading && <Cargando />}
      {!loading && error !== null && (
        <ErrorDeCarga className="mt-6" idioma={language} onReintentar={() => void reload()}>
          {tt.error}
        </ErrorDeCarga>
      )}
      {listo && !vacio && (
        <table className="tabla mt-8 max-w-3xl">
          <thead>
            <tr>
              <th scope="col">{tt.col_book}</th>
              <th scope="col" className="hidden sm:table-cell">{tt.new_book_currency}</th>
              <th scope="col" className="cifra">{tt.created_at}</th>
            </tr>
          </thead>
          <tbody className="text-md">
            {books.map((b) => (
              <tr key={b.id}>
                <th scope="row">
                  <Link href={`/workspace/pyme/${b.id}`} className={ENLACE_SUELTO}>
                    {b.name}
                  </Link>
                </th>
                <td className="hidden align-middle! text-n-700 sm:table-cell">{b.currency}</td>
                <td className="align-middle! cifra text-n-700">
                  {fechaCivil(b.createdAt, language, { day: 'numeric', month: 'short', year: 'numeric' })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </PymeSubpageShell>
  );
}

function CreateBookForm({
  onCancel,
  onCreated,
}: {
  onCancel?: () => void;
  onCreated: (b: PymeBook) => void;
}) {
  const { t } = useLanguage();
  const tt = t.pyme.landing;
  const id = useId();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<string>('COP');
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setFailed(false);
    try {
      const res = await fetch('/api/pyme/books', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed, currency }),
      });
      const json = (await res.json()) as { ok: boolean; book?: PymeBook };
      if (!res.ok || !json.ok || !json.book) throw new Error('create_failed');
      onCreated(json.book);
    } catch {
      setFailed(true);
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} aria-label={tt.create_book} className="mt-7 max-w-md space-y-5">
      <div>
        <label htmlFor={`${id}-nombre`} className={ETIQUETA}>{tt.new_book_name}</label>
        <input
          id={`${id}-nombre`}
          type="text"
          required
          maxLength={120}
          value={name}
          disabled={submitting}
          onChange={(e) => setName(e.target.value)}
          placeholder={tt.new_book_placeholder}
          className={CAMPO}
        />
      </div>
      <div>
        <label htmlFor={`${id}-moneda`} className={ETIQUETA}>{tt.new_book_currency}</label>
        <select
          id={`${id}-moneda`}
          value={currency}
          disabled={submitting}
          onChange={(e) => setCurrency(e.target.value)}
          className={CAMPO}
        >
          {CURRENCIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      {failed && <p role="alert" className="text-md text-danger">{tt.create_error}</p>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" loading={submitting} disabled={!name.trim()}>
          {tt.create_book}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" size="lg" disabled={submitting} onClick={onCancel}>
            {tt.new_book_cancel}
          </Button>
        )}
      </div>
    </form>
  );
}
