'use client';

import type { NotificationLogRow } from '@/lib/notifications/types';

// ---------------------------------------------------------------------------
// NotificationLogList — renders a table of recent notification log entries.
//
// Accepts items by prop so the parent (AlertDashboard) controls fetching.
// Status badge colors: sent=green, failed=red, skipped=gray, pending=amber.
// ---------------------------------------------------------------------------

interface Props {
  items: NotificationLogRow[];
}

function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { label: string; bg: string; text: string }> = {
    sent: { label: 'Enviado', bg: 'bg-success/10', text: 'text-n-900' },
    failed: { label: 'Fallido', bg: 'bg-danger/10', text: 'text-danger' },
    skipped: { label: 'Omitido', bg: 'bg-n-100', text: 'text-n-700' },
    pending: { label: 'Pendiente', bg: 'bg-gold-500/10', text: 'text-n-900' },
    delivered: { label: 'Entregado', bg: 'bg-success/10', text: 'text-n-900' },
  };
  const c = config[status] ?? { label: status, bg: 'bg-n-100', text: 'text-n-700' };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${c.bg} ${c.text}`}
    >
      {c.label}
    </span>
  );
}

function formatEvent(event: string): string {
  const labels: Record<string, string> = {
    'period.locked': 'Cierre de mes',
    'period.locked.with_warnings': 'Cierre con salvedades',
    'reconciliation.broken': 'Conciliación rota',
    'health_check.failed': 'Health check fallido',
    'anomaly.detected': 'Anomalía detectada',
  };
  return labels[event] ?? event;
}

function formatChannel(channel: string): string {
  const labels: Record<string, string> = {
    email: 'Email',
    web_push: 'Web Push',
    whatsapp: 'WhatsApp',
  };
  return labels[channel] ?? channel;
}

export function NotificationLogList({ items }: Props) {
  if (items.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-n-700">
        No hay notificaciones registradas en los últimos 30 días.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-n-200">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-n-200 bg-n-50">
            <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-n-700">
              Fecha
            </th>
            <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-n-700">
              Evento
            </th>
            <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-n-700">
              Canal
            </th>
            <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-n-700">
              Destinatario
            </th>
            <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-n-700">
              Estado
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-n-200">
          {items.map((item) => (
            <tr key={item.id} className="hover:bg-n-100 transition-colors">
              <td className="whitespace-nowrap px-4 py-3 text-n-700">
                {item.sentAt
                  ? new Date(item.sentAt).toLocaleString('es-CO', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })
                  : '—'}
              </td>
              <td className="px-4 py-3 text-n-800">{formatEvent(item.event)}</td>
              <td className="px-4 py-3 text-n-700">{formatChannel(item.channel)}</td>
              <td className="max-w-[180px] truncate px-4 py-3 text-n-700" title={item.recipientId}>
                {item.recipientId}
              </td>
              <td className="px-4 py-3">
                <StatusBadge status={item.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
