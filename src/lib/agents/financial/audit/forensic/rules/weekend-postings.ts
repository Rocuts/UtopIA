// ─── Regla: Asientos posteados en fin de semana / festivos ───────────────────
//
// Detecta journal_entries cuya entry_date cae en:
//   - sábado o domingo
//   - festivos colombianos DEL AÑO del asiento (calculados, no una lista fija)
//
// Día calendario (auditoria-calidad-26): entry_date es timestamptz. El día se
// evalúa en hora de Colombia (America/Bogota), no en UTC: un asiento del
// viernes 19:30 en Bogotá (sábado 00:30 UTC) es de viernes. Excepción: un
// instante exactamente a las 00:00:00.000 UTC es una FECHA sin hora (el
// formulario de asientos envía 'YYYY-MM-DD' y `new Date('YYYY-MM-DD')` lo
// fija a medianoche UTC); convertirlo a Bogotá lo correría al día anterior.
//
// Severidad:
//   - Algunos asientos en fin de semana → low
//   - > 30% de los asientos del período en fin de semana → high

import { domingoDePascua, festivosNacionales } from '@/data/calendars/festivos';
import type { ForensicRule, RuleInput, RuleResult, Anomaly } from '../types';
import { getPostedEntriesForPeriod } from '../repository';

// ---------------------------------------------------------------------------
// Festivos colombianos por año
// ---------------------------------------------------------------------------
// Fuente única: `src/data/calendars/festivos.ts` (Ley 51 de 1983 y Ley 2578 de
// 2026). Se usan sólo los festivos de ley: el Día Cívico del Decreto 500 de
// 2024 no es festivo; el calendario DIAN lo descuenta sólo para contar plazos
// en días hábiles.

function utcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

function isoUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Domingo de Pascua (calendario gregoriano). */
export const easterSunday = domingoDePascua;

/** Festivos nacionales de Colombia del año, como 'YYYY-MM-DD'. */
export function colombianHolidays(year: number): ReadonlySet<string> {
  return festivosNacionales(year);
}

// ---------------------------------------------------------------------------
// Día calendario en Colombia
// ---------------------------------------------------------------------------

const BOGOTA_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** ¿El instante es una fecha sin hora (medianoche UTC exacta)? */
function isDateOnly(date: Date): boolean {
  return (
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  );
}

/**
 * Fecha contable 'YYYY-MM-DD' del asiento en Colombia: medianoche UTC exacta
 * se lee como fecha sin hora; cualquier otro instante, en America/Bogota.
 */
export function toISODateLocal(date: Date): string {
  if (isDateOnly(date)) return isoUtc(date);
  const parts = BOGOTA_PARTS.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * Determina si una fecha es fin de semana o festivo colombiano. `holidays`
 * reemplaza el calendario calculado (útil en pruebas); por defecto se usan
 * los festivos del año del asiento.
 */
export function isNonWorkday(date: Date, holidays?: ReadonlySet<string>): boolean {
  const iso = toISODateLocal(date);
  const [y, m, d] = iso.split('-').map(Number);
  const dayOfWeek = utcDate(y, m, d).getUTCDay(); // 0=domingo, 6=sábado
  if (dayOfWeek === 0 || dayOfWeek === 6) return true;
  return (holidays ?? colombianHolidays(y)).has(iso);
}

const weekendPostingsRule: ForensicRule = {
  kind: 'weekend_posting',

  async run(input: RuleInput): Promise<RuleResult> {
    const entries = await getPostedEntriesForPeriod(
      input.workspaceId,
      input.periodId,
    );

    if (entries.length === 0) return { anomalies: [] };

    const nonWorkdayEntries = entries.filter((e) =>
      isNonWorkday(new Date(e.entryDate)),
    );

    if (nonWorkdayEntries.length === 0) return { anomalies: [] };

    const pct = nonWorkdayEntries.length / entries.length;
    const severity = pct > 0.30 ? 'high' : 'low';

    const affectedIds = nonWorkdayEntries.map((e) => e.id);
    const byDate = new Map<string, number>();
    for (const e of nonWorkdayEntries) {
      const dk = toISODateLocal(new Date(e.entryDate));
      byDate.set(dk, (byDate.get(dk) ?? 0) + 1);
    }

    const anomaly: Anomaly = {
      kind: 'weekend_posting',
      severity,
      description:
        `${nonWorkdayEntries.length} asiento${nonWorkdayEntries.length > 1 ? 's' : ''} ` +
        `posteado${nonWorkdayEntries.length > 1 ? 's' : ''} en fin de semana o festivo ` +
        `(${(pct * 100).toFixed(1).replace('.', ',')} % del período). ` +
        (severity === 'high'
          ? 'Porcentaje muy alto — revisar autorización de posteos fuera de horario.'
          : 'Revisar si corresponden a ajustes de cierre autorizados.'),
      affectedEntryIds: affectedIds,
      affectedAmountCop: '0',
      reviewUrl: `/workspace/contabilidad/asientos?period=${input.periodId}&ids=${affectedIds.join(',')}`,
      evidence: {
        nonWorkdayCount: nonWorkdayEntries.length,
        totalEntries: entries.length,
        percentage: parseFloat((pct * 100).toFixed(2)),
        byDate: Object.fromEntries(byDate),
        timeZone: 'America/Bogota',
      },
    };

    return { anomalies: [anomaly] };
  },
};

export default weekendPostingsRule;
