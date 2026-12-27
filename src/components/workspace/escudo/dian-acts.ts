import type { DianRequirementKind } from '@/lib/agents/financial/escudo-survival/fiscal-agent/types';

type KnownKind = Exclude<DianRequirementKind, 'desconocido'>;

/** Actos de la DIAN en el orden en que suelen llegar. */
export const DIAN_ACTS: readonly KnownKind[] = [
  'requerimiento_ordinario',
  'emplazamiento_corregir',
  'emplazamiento_no_declarar',
  'pliego_cargos',
  'requerimiento_especial',
  'liquidacion_oficial_revision',
];

export const DIAN_ACT_LABEL: Record<DianRequirementKind, { es: string; en: string }> = {
  requerimiento_ordinario: { es: 'Requerimiento ordinario', en: 'Ordinary notice' },
  requerimiento_especial: { es: 'Requerimiento especial', en: 'Special notice' },
  emplazamiento_corregir: { es: 'Emplazamiento para corregir', en: 'Notice to correct' },
  emplazamiento_no_declarar: { es: 'Emplazamiento por no declarar', en: 'Notice to file' },
  pliego_cargos: { es: 'Pliego de cargos', en: 'Charge brief' },
  liquidacion_oficial_revision: { es: 'Liquidación oficial de revisión', en: 'Official assessment' },
  desconocido: { es: 'Tipo desconocido', en: 'Unknown type' },
};

/** En español el plazo sale de `classificationFromKind`; ésta es su traducción. */
export const DIAN_TERM_EN: Record<KnownKind, string> = {
  requerimiento_ordinario:
    'The term set in the notice, which cannot be less than 15 calendar days (Art. 261 Ley 223/1995; Art. 686 E.T.).',
  emplazamiento_corregir: '1 month from notification to correct voluntarily (Art. 685 E.T.).',
  emplazamiento_no_declarar: 'The term set by the DIAN in the notice (Art. 715 E.T.).',
  pliego_cargos:
    '1 month from notification to answer the charges (e.g. Arts. 651 and 860 E.T.); check the term stated in the act.',
  requerimiento_especial: '3 months from notification to answer (Art. 707 E.T.).',
  liquidacion_oficial_revision: '2 months to file an appeal for reconsideration (Art. 720 E.T.).',
};
