'use client';

import { useState } from 'react';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { Bell, Plus, Trash2, RefreshCw } from 'lucide-react';
import type { NotificationLogRow, NotificationSubscriptionRow } from '@/lib/notifications/types';
import { SubscriptionForm } from './notifications/SubscriptionForm';
import { NotificationLogList } from './notifications/NotificationLogList';

// ---------------------------------------------------------------------------
// AlertDashboard — workspace panel for notification subscriptions + log.
//
// Layout:
//   Section 1: "Suscripciones activas" — list + "Agregar" button that mounts
//              SubscriptionForm inline (no modal).
//   Section 2: "Notificaciones recientes" — NotificationLogList.
//
// Colores por rol (escala n-*): sigue el tema claro/oscuro del shell.
// ---------------------------------------------------------------------------

async function fetchSubscriptions(signal: AbortSignal): Promise<NotificationSubscriptionRow[]> {
  const res = await fetch('/api/notifications/subscriptions', { signal });
  if (!res.ok) throw new Error(`${res.status}`);
  const data = (await res.json()) as { items: NotificationSubscriptionRow[] };
  return data.items ?? [];
}

async function fetchLog(signal: AbortSignal): Promise<NotificationLogRow[]> {
  try {
    const res = await fetch('/api/notifications/log', { signal });
    if (!res.ok) return [];
    const data = (await res.json()) as { items: NotificationLogRow[] };
    return data.items ?? [];
  } catch {
    return [];
  }
}

export function AlertDashboard() {
  const subs = useAsyncResource(fetchSubscriptions);
  const log = useAsyncResource(fetchLog);
  const subscriptions = subs.data ?? [];
  const logItems = log.data ?? [];
  const loadingSubs = subs.loading;
  const loadingLog = log.loading;
  const fetchError = subs.error ? 'No se pudieron cargar las suscripciones.' : null;
  const [showForm, setShowForm] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleDelete(id: string) {
    if (!confirm('¿Cancelar esta suscripción? Ya no recibirás notificaciones en este correo.')) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/notifications/subscriptions/${id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error(`${res.status}`);
      subs.setData((prev) => (prev ?? []).filter((s) => s.id !== id));
    } catch {
      alert('Error al eliminar la suscripción. Por favor intenta de nuevo.');
    } finally {
      setDeletingId(null);
    }
  }

  function handleFormSuccess(row: NotificationSubscriptionRow) {
    subs.setData((rows) => {
      const prev = rows ?? [];
      const exists = prev.findIndex((s) => s.id === row.id);
      if (exists >= 0) {
        return prev.map((s) => (s.id === row.id ? row : s));
      }
      return [row, ...prev];
    });
    setShowForm(false);
  }

  const activeSubs = subscriptions.filter((s) => s.active);

  return (
    <div className="space-y-8">
      {/* ── Section 1: Subscriptions ─────────────────────────────────────── */}
      <section className="rounded-xl border border-n-200 bg-n-50 p-6">
        <div className="mb-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Bell className="h-4 w-4 text-gold-700" />
            <h2 className="text-sm font-semibold text-n-1000">Suscripciones activas</h2>
            {!loadingSubs && (
              <span className="rounded-full bg-n-100 px-2 py-0.5 text-xs text-n-700">
                {activeSubs.length}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { void subs.reload(); void log.reload(); }}
              type="button"
              title="Actualizar"
              aria-label="Actualizar"
              className="rounded-lg p-1.5 text-n-700 transition hover:bg-n-100 hover:text-n-1000"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            {!showForm && (
              <button
                onClick={() => setShowForm(true)}
                className="flex items-center gap-1.5 rounded-lg bg-gold-500/10 px-3 py-1.5 text-xs font-medium text-gold-700 transition hover:bg-gold-500/20"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar
              </button>
            )}
          </div>
        </div>

        {fetchError && (
          <p role="alert" className="mb-4 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
            {fetchError}
          </p>
        )}

        {/* Inline form */}
        {showForm && (
          <div className="mb-5">
            <SubscriptionForm
              onSuccess={handleFormSuccess}
              onCancel={() => setShowForm(false)}
            />
          </div>
        )}

        {/* Subscriptions list */}
        {loadingSubs ? (
          <div className="space-y-2.5">
            {[1, 2].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-n-200" />
            ))}
          </div>
        ) : activeSubs.length === 0 ? (
          <p className="py-4 text-center text-sm text-n-600">
            Sin suscripciones activas. Agrega una para recibir alertas por email.
          </p>
        ) : (
          <ul className="space-y-2">
            {activeSubs.map((sub) => (
              <li
                key={sub.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-n-200 bg-n-0 px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-n-1000">{sub.recipientId}</p>
                  <p className="mt-0.5 text-xs text-n-700">
                    {sub.label ? `${sub.label} · ` : ''}
                    {((sub.events ?? []) as string[]).length} eventos ·{' '}
                    <span className="capitalize">{sub.channel}</span>
                  </p>
                </div>
                <button
                  onClick={() => handleDelete(sub.id)}
                  disabled={deletingId === sub.id}
                  type="button"
                  title="Eliminar suscripción"
                  aria-label={`Eliminar suscripción de ${sub.recipientId}`}
                  className="shrink-0 rounded-lg p-1.5 text-n-600 transition hover:bg-danger/10 hover:text-danger disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Section 2: Recent log ─────────────────────────────────────────── */}
      <section className="rounded-xl border border-n-200 bg-n-50 p-6">
        <div className="mb-5 flex items-center gap-2.5">
          <h2 className="text-sm font-semibold text-n-1000">Notificaciones recientes</h2>
          <span className="text-xs text-n-600">(últimos 30 días)</span>
        </div>

        {loadingLog ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-lg bg-n-200" />
            ))}
          </div>
        ) : (
          <NotificationLogList items={logItems} />
        )}
      </section>
    </div>
  );
}
