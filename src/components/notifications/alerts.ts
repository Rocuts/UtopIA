import type { InsightAction, InsightSeverity } from '@/lib/notifications/insight-types';
import type { PillarId } from '@/lib/pillars/types';

export type AlertStatus = 'pending' | 'snoozed' | 'resolved' | 'escalated';
export type AlertAction = 'resolve' | 'snooze' | 'unsnooze';

/** Alerta registrada, tal como la entrega `/api/sentinel/alerts`. */
export interface AlertItem {
  id: string;
  pillar: PillarId;
  severity: InsightSeverity;
  status: AlertStatus;
  subject: string;
  hallazgo?: string | null;
  impacto?: string | null;
  accionRecomendada?: InsightAction | null;
  vars?: unknown;
  createdAt: string;
  snoozedUntil?: string | null;
}

const PILLARS = new Set(['escudo', 'valor', 'verdad', 'futuro']);
const STATUSES = new Set(['pending', 'snoozed', 'resolved', 'escalated']);
const SEVERITY_ORDER: Record<InsightSeverity, number> = { critico: 0, advertencia: 1, informativo: 2 };

/** Primero lo más grave; dentro de cada gravedad, lo más reciente. */
export function sortAlerts<T extends Pick<AlertItem, 'severity' | 'createdAt'>>(alerts: readonly T[]): T[] {
  return [...alerts].sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.createdAt.localeCompare(a.createdAt),
  );
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);

/** Filas del API → alertas; descarta las que no traen los campos mínimos. */
export function toAlerts(raw: unknown): AlertItem[] {
  const rows = Array.isArray(raw) ? raw : (raw as { alerts?: unknown } | null)?.alerts;
  if (!Array.isArray(rows)) return [];
  return sortAlerts(
    (rows as Record<string, unknown>[]).flatMap((row): AlertItem[] => {
      if (
        typeof row.id !== 'string' ||
        typeof row.subject !== 'string' ||
        !PILLARS.has(String(row.pillar)) ||
        !(String(row.severity) in SEVERITY_ORDER)
      ) {
        return [];
      }
      return [
        {
          id: row.id,
          pillar: row.pillar as PillarId,
          severity: row.severity as InsightSeverity,
          status: STATUSES.has(String(row.status)) ? (row.status as AlertStatus) : 'pending',
          subject: row.subject,
          hallazgo: text(row.hallazgo),
          impacto: text(row.impacto),
          accionRecomendada: (row.accionRecomendada as InsightAction | undefined) ?? null,
          vars: row.vars,
          createdAt: text(row.createdAt) ?? '',
          snoozedUntil: text(row.snoozedUntil),
        },
      ];
    }),
  );
}

export async function fetchActiveAlerts(signal?: AbortSignal): Promise<AlertItem[]> {
  const res = await fetch('/api/sentinel/alerts?status=pending,snoozed,escalated', {
    cache: 'no-store',
    signal,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return toAlerts(await res.json());
}

export async function updateAlert(alertId: string, action: AlertAction): Promise<void> {
  const res = await fetch('/api/sentinel/alerts', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ alertId, action }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

/** Claves i18n crudas (p. ej. «escudo.fiscal.alert.a5_sin_provision»): no son texto para mostrar. */
function esClaveI18n(s: string): boolean {
  return /^[a-z0-9_]+(\.[a-z0-9_]+)+$/i.test(s.trim());
}

/**
 * Texto legible del hallazgo de una alerta. Las alertas de impuestos persisten
 * `hallazgo` = clave i18n (`fiscalAlertaToInsight`); se resuelve con el rótulo
 * del diccionario por `vars.codigo`. Una clave sin rótulo no se pinta: `null`.
 */
export function hallazgoLegible(
  alert: { hallazgo?: string | null; vars?: unknown },
  alertasEscudo: Readonly<Record<string, string | undefined>>,
): string | null {
  const h = alert.hallazgo;
  if (!h || !h.trim()) return null;
  if (!esClaveI18n(h)) return h;
  const vars = alert.vars as { codigo?: unknown } | null | undefined;
  const codigo = typeof vars?.codigo === 'string' ? vars.codigo : null;
  const label = codigo ? alertasEscudo[codigo] : undefined;
  return typeof label === 'string' && label.trim() ? label : null;
}

/** Acción recomendada, sólo si trae texto legible y lleva a una ruta interna. */
export function recommendedLink(alert: Pick<AlertItem, 'accionRecomendada'>): { label: string; href: string } | null {
  const { label, href } = alert.accionRecomendada ?? {};
  if (!label?.trim() || esClaveI18n(label) || !href || !/^\/(?!\/)/.test(href)) return null;
  return { label, href };
}
