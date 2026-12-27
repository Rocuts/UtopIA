'use client';

import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { FactDTO } from '@/lib/facts/dto';
import { centavosToDisplay } from '@/lib/facts/panel-helpers';

const KIND_LABEL: Record<string, { es: string; en: string }> = {
  narrative: { es: 'Hecho del negocio', en: 'Business event' },
  donation: { es: 'Donación', en: 'Donation' },
  leasing: { es: 'Leasing', en: 'Leasing' },
  loss_carryforward: { es: 'Pérdida fiscal', en: 'Loss carryforward' },
};

export function FactRow({
  fact,
  history,
  language,
  busy,
  onEdit,
  onRevoke,
}: {
  fact: FactDTO;
  /** Versiones anteriores, la más reciente primero. */
  history: FactDTO[];
  language: 'es' | 'en';
  busy: boolean;
  onEdit: () => void;
  onRevoke: () => void;
}) {
  const [open, setOpen] = useState<'history' | 'revoke' | null>(null);
  const t = (es: string, en: string) => (language === 'es' ? es : en);
  const day = (iso: string) => new Date(iso).toLocaleDateString(language === 'es' ? 'es-CO' : 'en-US', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const isActive = fact.status === 'active';
  const editable = fact.kind === 'narrative' || fact.kind === 'donation';
  const amount = fact.structured?.montoCentavos;
  const article = fact.structured?.articulo;

  return (
    <>
      <tr>
        <th scope="row" className="max-w-md">
          <span className="block font-medium">{fact.title}</span>
          <span className="mt-0.5 block text-n-700">{fact.body}</span>
          {history.length > 0 && (
            <button
              type="button"
              aria-expanded={open === 'history'}
              onClick={() => setOpen(open === 'history' ? null : 'history')}
              className="mt-1 rounded-xs text-n-1000 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500"
            >
              {t(`Versiones anteriores (${history.length})`, `Previous versions (${history.length})`)}
            </button>
          )}
        </th>
        <td>
          {(KIND_LABEL[fact.kind] ?? KIND_LABEL.narrative)[language]}
          {typeof article === 'string' && <span className="block text-n-700">Art. {article} E.T.</span>}
        </td>
        <td>{fact.fiscalPeriod ?? ''}</td>
        <td className="cifra">
          {typeof amount === 'string' ? centavosToDisplay(amount) : fact.kind === 'donation' ? 'N/D' : ''}
        </td>
        <td className="pl-6!">
          {day(fact.createdAt)}
          <span className="block text-n-700">
            {fact.source === 'chat' ? t('Desde el asistente', 'From the assistant') : t('A mano', 'Manually')}
          </span>
        </td>
        <td>
          <Badge variant="status" status={isActive ? 'success' : 'neutral'}>
            {isActive ? t('Activo', 'Active') : t('Revocado', 'Revoked')}
          </Badge>
          {isActive && fact.fiscalPeriod && (
            <span className="mt-1 block text-n-700">
              {t(`Entra en los informes de ${fact.fiscalPeriod}`, `Included in ${fact.fiscalPeriod} reports`)}
            </span>
          )}
        </td>
        <td className="cifra">
          {isActive && (
            <span className="inline-flex gap-2">
              {editable && (
                <Button size="sm" variant="secondary" onClick={onEdit} disabled={busy}>{t('Editar', 'Edit')}</Button>
              )}
              <Button size="sm" variant="ghost" aria-expanded={open === 'revoke'} onClick={() => setOpen(open === 'revoke' ? null : 'revoke')} disabled={busy}>
                {t('Revocar', 'Revoke')}
              </Button>
            </span>
          )}
        </td>
      </tr>
      {open === 'history' && (
        <tr>
          <td colSpan={7}>
            <ul className="space-y-1 text-n-700">
              {history.map((h) => (
                <li key={h.id}>
                  <span className="mr-3 inline-block w-24">{day(h.createdAt)}</span>
                  {h.title}
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
      {open === 'revoke' && (
        <tr>
          <td colSpan={7}>
            <div role="group" aria-label={t('Confirmar la revocación', 'Confirm revocation')} className="sticky left-0 flex max-w-[calc(100vw-2.5rem)] flex-wrap items-center gap-3">
              <p>
                {t(
                  `¿Revocar «${fact.title}»? Deja de usarse en los informes y queda en el historial.`,
                  `Revoke “${fact.title}”? It stops being used in reports and stays in the history.`,
                )}
              </p>
              <Button size="sm" variant="danger" loading={busy} onClick={onRevoke}>{t('Revocar', 'Revoke')}</Button>
              <Button size="sm" variant="secondary" onClick={() => setOpen(null)} disabled={busy}>{t('Cancelar', 'Cancel')}</Button>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
