'use client';

/**
 * Renglones leídos de fotos que esperan confirmación. La lectura puede
 * equivocarse en fecha, valor o categoría: todo es editable antes de guardar y
 * lo no confirmado no suma en los informes.
 */
import { useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { CAMPO, Cargando, ErrorDeCarga } from './ui';
import type { PymeEntry, PymeEntryKind } from './types';

interface DraftEdit {
  entryDate: string; // YYYY-MM-DD
  description: string;
  kind: PymeEntryKind;
  amount: string; // texto, para no perder decimales mientras se escribe
  category: string;
}

/** Borrador con su copia editable: van juntos para que nunca se desfasen. */
interface Draft {
  entry: PymeEntry;
  edit: DraftEdit;
}

const NO_DRAFTS: Draft[] = [];

async function fetchDrafts(bookId: string, signal: AbortSignal): Promise<Draft[]> {
  const res = await fetch(
    `/api/pyme/entries?bookId=${encodeURIComponent(bookId)}&status=draft&limit=200`,
    { signal },
  );
  const json = (await res.json()) as { ok: boolean; entries?: PymeEntry[] };
  if (!res.ok || !json.ok || !json.entries) throw new Error('load_failed');
  return json.entries.map((entry) => ({
    entry,
    edit: {
      entryDate: (entry.entryDate ?? '').slice(0, 10),
      description: entry.description ?? '',
      kind: entry.kind,
      amount: String(entry.amount ?? ''),
      category: entry.category ?? '',
    },
  }));
}

async function confirmar({ entry, edit }: Draft): Promise<boolean> {
  const amount = Number(edit.amount);
  const description = edit.description.trim();
  if (!Number.isFinite(amount) || amount <= 0 || !description || !edit.entryDate) return false;
  try {
    const res = await fetch(`/api/pyme/entries/${entry.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryDate: edit.entryDate,
        description,
        kind: edit.kind,
        amount,
        category: edit.category.trim() || undefined,
        status: 'confirmed',
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function EntryReview({
  bookId,
  refreshKey,
}: {
  bookId: string;
  /** Cambia desde el padre para volver a consultar (p. ej. al terminar una foto). */
  refreshKey?: number;
}) {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const tt = t.pyme.review;
  const id = useId();
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // `refreshKey` no viaja en la petición: cambia la identidad del loader.
  const load = useMemo(() => {
    void refreshKey;
    return (signal: AbortSignal) => fetchDrafts(bookId, signal);
  }, [bookId, refreshKey]);
  const { data, loading, error, reload, setData } = useAsyncResource(load);
  const drafts = data ?? NO_DRAFTS;

  const quitar = (ids: Set<string>) =>
    setData((prev) => prev?.filter((d) => !ids.has(d.entry.id)));

  const editar = (entryId: string, patch: Partial<DraftEdit>) =>
    setData((prev) =>
      prev?.map((d) => (d.entry.id === entryId ? { ...d, edit: { ...d.edit, ...patch } } : d)),
    );

  const eliminar = async (entryId: string) => {
    try {
      const res = await fetch(`/api/pyme/entries/${entryId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('delete_failed');
      quitar(new Set([entryId]));
      setFeedback(tt.deleted);
    } catch {
      setFeedback(tt.delete_error);
    }
  };

  const confirmarTodos = async () => {
    if (saving || drafts.length === 0) return;
    setSaving(true);
    setFeedback(null);
    const ok = await Promise.all(drafts.map(confirmar));
    const guardados = new Set(drafts.filter((_, i) => ok[i]).map((d) => d.entry.id));
    const pendientes = drafts.length - guardados.size;
    // Los que fallaron se quedan en pantalla con lo que la persona corrigió.
    quitar(guardados);
    setFeedback(
      [
        guardados.size > 0 && tt.confirmed_count.replace('{n}', String(guardados.size)),
        pendientes > 0 && tt.pending_count.replace('{n}', String(pendientes)),
      ]
        .filter(Boolean)
        .join(' '),
    );
    setSaving(false);
  };

  return (
    <section aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} className="font-heading text-xl text-n-1000">{tt.title}</h2>
      {loading ? (
        <Cargando filas={3} />
      ) : error !== null ? (
        <ErrorDeCarga className="mt-3" idioma={language} onReintentar={() => void reload()}>
          {tt.load_error}
        </ErrorDeCarga>
      ) : (
        <p className="mt-1 text-md text-n-700">{drafts.length === 0 ? tt.no_entries : tt.subtitle}</p>
      )}
      <p role="status" className="mt-2 text-md font-semibold text-n-1000">{feedback}</p>

      {!loading && drafts.length > 0 && (
        <>
          <ul className="mt-2 border-t border-n-300">
            {drafts.map(({ entry, edit }, i) => {
              const campo = (n: string) => `${id}-${i}-${n}`;
              const rotulo = 'mb-1 block text-sm text-n-700';
              return (
                <li
                  key={entry.id}
                  className="grid grid-cols-2 gap-x-3 gap-y-3 border-b border-n-300 py-5 lg:grid-cols-[minmax(0,2fr)_8rem_10rem_11rem_minmax(0,1fr)_auto] lg:items-end"
                >
                  <div className="col-span-2 lg:col-span-1">
                    <label htmlFor={campo('detalle')} className={rotulo}>{tt.col_description}</label>
                    <input
                      id={campo('detalle')}
                      type="text"
                      maxLength={500}
                      value={edit.description}
                      onChange={(e) => editar(entry.id, { description: e.target.value })}
                      className={CAMPO}
                    />
                  </div>
                  <div>
                    <label htmlFor={campo('tipo')} className={rotulo}>{tt.col_kind}</label>
                    <select
                      id={campo('tipo')}
                      value={edit.kind}
                      onChange={(e) => editar(entry.id, { kind: e.target.value as PymeEntryKind })}
                      className={CAMPO}
                    >
                      <option value="ingreso">{tt.ingreso}</option>
                      <option value="egreso">{tt.egreso}</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor={campo('valor')} className={rotulo}>{tt.col_amount}</label>
                    <input
                      id={campo('valor')}
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={edit.amount}
                      onChange={(e) => editar(entry.id, { amount: e.target.value })}
                      className={`${CAMPO} text-right tabular-nums`}
                    />
                  </div>
                  <div>
                    <label htmlFor={campo('fecha')} className={rotulo}>{tt.col_date}</label>
                    <input
                      id={campo('fecha')}
                      type="date"
                      value={edit.entryDate}
                      onChange={(e) => editar(entry.id, { entryDate: e.target.value })}
                      className={CAMPO}
                    />
                  </div>
                  <div>
                    <label htmlFor={campo('categoria')} className={rotulo}>{tt.col_category}</label>
                    <input
                      id={campo('categoria')}
                      type="text"
                      maxLength={120}
                      value={edit.category}
                      onChange={(e) => editar(entry.id, { category: e.target.value })}
                      className={CAMPO}
                    />
                  </div>
                  {entry.confidence !== null && (
                    <p
                      className={`self-center text-sm lg:order-last lg:col-span-full ${entry.confidence < 0.5 ? 'font-semibold text-danger' : 'text-n-700'}`}
                    >
                      {tt.col_confidence}: {Math.round(entry.confidence * 100)}
                      {es ? ' %' : '%'}
                      {entry.confidence < 0.5 && `. ${tt.low_confidence}`}
                    </p>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="lg"
                    className="col-start-2 justify-self-end px-3 lg:col-start-auto"
                    aria-label={`${tt.delete} ${edit.description}`}
                    onClick={() => void eliminar(entry.id)}
                  >
                    {tt.delete}
                  </Button>
                </li>
              );
            })}
          </ul>
          <Button size="lg" className="mt-5 w-full sm:w-auto" loading={saving} onClick={() => void confirmarTodos()}>
            {tt.confirm_all}
          </Button>
        </>
      )}
    </section>
  );
}
