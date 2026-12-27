'use client';

/**
 * Alertas fiscales guardadas. Se marcan como resueltas con
 * PATCH /api/escudo/fiscal-anchor/alerts/[id]; la fila sólo se quita cuando el
 * servidor lo confirma.
 */

import { useCallback, useState } from 'react';

import { Badge, type StatusLevel } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { dict } from '@/lib/i18n/dictionaries';
import type { AlertView } from '@/lib/sentinel/alert-view';
import { cn } from '@/lib/utils';
import { STACKED, type Lang } from './report-ui';

const SEVERITY: Record<AlertView['severidad'], { status: StatusLevel; es: string; en: string }> = {
  error: { status: 'danger', es: 'Error', en: 'Error' },
  warning: { status: 'warning', es: 'Advertencia', en: 'Warning' },
  info: { status: 'neutral', es: 'Informativa', en: 'Information' },
};

export function FiscalAlertsPanel({ alertas, language }: { alertas: AlertView[]; language: Lang }) {
  const t = dict[language].elite.areas.escudo.alerts;
  const byCode = dict[language].elite.areas.escudo.fiscalAnchor.alertas as Readonly<Record<string, string | undefined>>;
  const [resolvedIds, setResolvedIds] = useState<ReadonlySet<string>>(new Set());
  const [resolvingIds, setResolvingIds] = useState<ReadonlySet<string>>(new Set());

  const [failedId, setFailedId] = useState<string | null>(null);

  const resolve = useCallback(async (id: string) => {
    setFailedId(null);
    setResolvingIds((prev) => new Set(prev).add(id));
    try {
      const res = await fetch(`/api/escudo/fiscal-anchor/alerts/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resolve' }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setResolvedIds((prev) => new Set(prev).add(id));
    } catch {
      setFailedId(id);
    } finally {
      setResolvingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }, []);

  const visible = alertas.filter((a) => !resolvedIds.has(a.id) && a.status !== 'resolved');
  if (visible.length === 0) return null;

  return (
    <section aria-labelledby="alertas-fiscales">
      <h2 id="alertas-fiscales" className="font-heading text-xl leading-display text-n-1000">
        {t.title}
      </h2>
      <div className="relative mt-3 overflow-x-auto">
        <table className={cn('tabla sm:min-w-[44rem]', STACKED)}>
          <thead>
            <tr>
              <th scope="col">{t.alert}</th>
              <th scope="col">{t.action}</th>
              <th scope="col">{t.norm}</th>
              <th scope="col"><span className="sr-only">{t.resolve}</span></th>
            </tr>
          </thead>
          <tbody>
            {visible.map((a) => (
              <tr key={a.id}>
                <th scope="row">
                  <Badge variant="status" status={SEVERITY[a.severidad].status}>
                    {SEVERITY[a.severidad][language]}
                  </Badge>
                  <span className="mt-1.5 block font-semibold">{a.titulo}</span>
                  {/* `mensaje` guarda la clave del texto, no el texto. */}
                  <span className="mt-0.5 block text-n-700">{byCode[a.codigo] ?? a.mensaje}</span>
                </th>
                <td data-label={t.action} className="text-n-800">{a.accion}</td>
                <td data-label={t.norm} className="text-n-700">{a.norma}</td>
                <td className="cifra">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="max-md:h-10"
                    loading={resolvingIds.has(a.id)}
                    onClick={() => resolve(a.id)}
                    aria-label={`${t.resolve}: ${a.titulo}`}
                  >
                    {t.resolve}
                  </Button>
                  {failedId === a.id && (
                    <p role="alert" className="mt-1.5 text-sm text-danger">{t.resolveError}</p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
