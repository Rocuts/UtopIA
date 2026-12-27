'use client';

import { useEffect, useState } from 'react';
import { getActiveNarrativesForReportAction } from '@/lib/facts/actions/report-facts-actions';
import type { FactDTO } from '@/lib/facts/dto';

interface HechosEmpresaConfirmProps {
  fiscalPeriod: string;
  /** IDs actualmente EXCLUIDOS (controlado por el padre). */
  excludedIds: string[];
  onToggle: (factId: string) => void;
  language: 'es' | 'en';
}

/**
 * Confirmación human-in-the-loop pre-reporte (Ola 2): lista los hechos NARRATIVOS
 * del negocio que se incluirán como contexto en el reporte, con un toggle por hecho
 * para EXCLUIRLO sólo en esta corrida (no muta la DB). Sólo se muestra si hay hechos.
 */
export function HechosEmpresaConfirm({
  fiscalPeriod,
  excludedIds,
  onToggle,
  language,
}: HechosEmpresaConfirmProps) {
  const t = (es: string, en: string) => (language === 'es' ? es : en);
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'ready'; facts: FactDTO[] } | { status: 'error' }
  >({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    getActiveNarrativesForReportAction(fiscalPeriod)
      .then((facts) => {
        if (alive) setState({ status: 'ready', facts });
      })
      .catch(() => {
        if (alive) setState({ status: 'error' });
      });
    return () => {
      alive = false;
    };
  }, [fiscalPeriod]);

  if (state.status !== 'ready' || state.facts.length === 0) {
    // Silencioso: mientras carga, en error, o sin hechos → no se muestra nada
    // (evita el flash de "Cargando…" en Fase-1-anónima, donde el read action
    // habitualmente resuelve en []).
    return null;
  }

  const includedCount = state.facts.filter((f) => !excludedIds.includes(f.id)).length;

  return (
    <section className="max-w-2xl border-t border-n-200 pt-5">
      <h4 className="text-md font-semibold text-n-1000">
        {t(
          `Hechos del negocio que se incluyen: ${includedCount} de ${state.facts.length}`,
          `Business facts included: ${includedCount} of ${state.facts.length}`,
        )}
      </h4>
      <p className="mt-1 text-sm leading-body text-n-700">
        {t(
          'Sirven de contexto para redactar el informe. Desmarque un hecho para dejarlo por fuera sólo esta vez; no se elimina.',
          'They give context to the report narrative. Clear a fact to leave it out this time only; it is not deleted.',
        )}
      </p>
      <ul className="mt-3 border-t border-n-900">
        {state.facts.map((f) => {
          const included = !excludedIds.includes(f.id);
          return (
            <li key={f.id} className="border-b border-n-200">
              <label className="flex cursor-pointer items-start gap-3 py-2.5">
                <input
                  type="checkbox"
                  checked={included}
                  onChange={() => onToggle(f.id)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-n-900"
                />
                <span className="text-sm">
                  <span className="font-medium text-n-1000">{f.title}</span>
                  {f.body && <span className="block text-n-700">{f.body}</span>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
