// ---------------------------------------------------------------------------
// "Resultado ya emitido" — textos y lectura de la marca `reused`
// ---------------------------------------------------------------------------
// Módulo puro que comparten la UI y sus pruebas. /financial-audit y
// /financial-quality marcan `reused: true` e `issuedAt` cuando devuelven un
// resultado que ya existía en vez de correr los agentes.
// ---------------------------------------------------------------------------

type Lang = 'es' | 'en';

export const AUDIT_REUSE_COPY = {
  es: {
    partIv: 'los dictámenes (Parte IV)',
    partV: 'la meta-auditoría (Parte V)',
    and: ' y ',
    issued: 'Resultado ya emitido: {parts} de esta versión del informe se generaron el {date} y se muestran sin volver a ejecutar los agentes.',
    regenerate: 'Regenerar',
    regenerating: 'Regenerando…',
    hint: 'Ejecuta de nuevo los agentes sobre la misma versión del informe; el veredicto puede ser distinto.',
    failed: 'No se pudo regenerar: {detail}',
  },
  en: {
    partIv: 'the audit opinions (Part IV)',
    partV: 'the meta-audit (Part V)',
    and: ' and ',
    issued: 'Result already issued: {parts} for this report version were generated on {date} and are shown without running the agents again.',
    regenerate: 'Regenerate',
    regenerating: 'Regenerating…',
    hint: 'Runs the agents again on the same report version; the verdict may differ.',
    failed: 'Could not regenerate: {detail}',
  },
} as const;

/** Fecha de emisión si el resultado se reutilizó; null si se generó ahora. */
function reusedIssuedAt(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null;
  const r = result as { reused?: unknown; issuedAt?: unknown };
  return r.reused === true ? (typeof r.issuedAt === 'string' ? r.issuedAt : '') : null;
}

/** ¿El servidor devolvió este resultado sin volver a correr los agentes? */
export function isReusedAuditResult(result: unknown): boolean {
  return reusedIssuedAt(result) !== null;
}

/** Aviso cuando alguna Parte en pantalla es un resultado reutilizado; null si ninguna. */
export function auditReuseNotice(auditReport: unknown, qualityReport: unknown, language: Lang): string | null {
  const copy = AUDIT_REUSE_COPY[language];
  const audit = reusedIssuedAt(auditReport);
  const quality = reusedIssuedAt(qualityReport);
  if (audit === null && quality === null) return null;
  const day = (iso: string) => iso.slice(0, 10) || 'N/D';
  const dates = [...new Set([audit, quality].filter((d): d is string => d !== null).map(day))];
  const parts = [...(audit !== null ? [copy.partIv] : []), ...(quality !== null ? [copy.partV] : [])];
  return copy.issued.replace('{parts}', parts.join(copy.and)).replace('{date}', dates.join(copy.and));
}
