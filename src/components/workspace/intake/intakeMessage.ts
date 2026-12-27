/**
 * Convierte lo que la persona escribió en un asistente de intake en el primer
 * mensaje de la consulta.
 *
 * Antes, los asistentes abrían un chat vacío y descartaban el formulario. El
 * mensaje queda visible en la conversación, así que la persona ve exactamente
 * qué se envió. Un campo sin dato se declara "No indicado": nunca se convierte
 * en cero ni se omite en silencio.
 */

import { dict } from '@/lib/i18n/dictionaries';
import type {
  CompanyMetadata,
  DianDefenseIntake,
  DueDiligenceIntake,
  FinancialIntelIntake,
  TaxRefundIntake,
} from '@/types/platform';

type Language = 'es' | 'en';

/** Casos que se atienden en el chat a través del asistente genérico. */
export type GenericChatCaseType =
  | 'tax_planning'
  | 'transfer_pricing'
  | 'business_valuation'
  | 'fiscal_audit_opinion'
  | 'tax_reconciliation'
  | 'feasibility_study';

export interface GenericChatIntake {
  caseType: GenericChatCaseType;
  company: CompanyMetadata;
  period: string;
  specialInstructions?: string;
}

export type ChatIntake =
  | DianDefenseIntake
  | TaxRefundIntake
  | DueDiligenceIntake
  | FinancialIntelIntake
  | GenericChatIntake;

/** Tope del texto libre: el servidor rechaza mensajes de más de 10.000 caracteres. */
const FREE_TEXT_MAX_CHARS = 4_000;

/**
 * NIT sin puntos de miles ("900123456-7"): el formato con el que el servidor
 * deriva el último dígito (vencimientos) y lo oculta antes del modelo.
 */
function plainNit(nit: string): string {
  return nit.replace(/[.\s]/g, '');
}

export function buildIntakeMessage(intake: ChatIntake, language: Language): string {
  const t = dict[language].intake;
  const c = t.common;
  const p = t.preview;
  const m = t.message;

  const text = (value: string | null | undefined): string => value?.trim() || m.notProvided;
  const cop = (value: number | null | undefined): string =>
    value == null ? m.notProvided : `$${value.toLocaleString('es-CO')} COP`;
  const range = (from: string, to: string): string =>
    from || to ? `${text(from)} – ${text(to)}` : m.notProvided;

  const rows: Array<[label: string, value: string]> = [];
  let freeText: string | undefined;

  switch (intake.caseType) {
    case 'dian_defense': {
      const act = p.actLabels[intake.actType];
      const actDetail = intake.actTypeOther?.trim();
      rows.push(
        [p.rowActType, actDetail ? `${act} (${actDetail})` : act],
        [p.rowTaxes, intake.taxes.map((x) => t.dian.taxOptions[x]).join(', ') || m.notProvided],
        [c.period, range(intake.periodStart, intake.periodEnd)],
        [p.rowDisputedAmount, cop(intake.disputedAmount)],
        [p.rowDeadline, text(intake.responseDeadline)],
        [m.rowFile, text(intake.expedienteNumber)],
      );
      freeText = intake.additionalContext;
      break;
    }
    case 'tax_refund':
      rows.push(
        [c.stepType, p.taxTypeLabels[intake.taxType]],
        [c.period, text(intake.period)],
        [p.rowApproxAmount, cop(intake.approximateAmount)],
        [p.rowAlreadyFiled, intake.alreadyFiled ? c.yes : c.no],
      );
      if (intake.alreadyFiled) rows.push([m.rowFiling, text(intake.filingNumber)]);
      break;
    case 'due_diligence':
      rows.push(
        [p.rowPurpose, p.purposeLabels[intake.purpose]],
        [c.companyName, text(intake.companyName)],
        [c.nit, text(plainNit(intake.nit))],
        [c.entityType, intake.entityType === 'otro' ? c.other : intake.entityType],
        [c.niifGroup, c.niifGroupValue.replace('{n}', String(intake.niifGroup))],
        [c.period, range(intake.periodStart, intake.periodEnd)],
      );
      break;
    case 'financial_intel':
      rows.push(
        [p.rowAnalyses, intake.analyses.map((a) => p.analysisLabels[a]).join(', ') || m.notProvided],
        [c.period, text(intake.period)],
      );
      freeText = intake.specificQuestion;
      break;
    default:
      rows.push(
        [c.companyName, text(intake.company.name)],
        [c.nit, text(plainNit(intake.company.nit))],
        [c.entityType, intake.company.entityType === 'otro' ? c.other : intake.company.entityType],
        [c.sector, text(intake.company.sector)],
        [c.city, text(intake.company.city)],
        [p.rowFiscalPeriod, text(intake.period)],
      );
      freeText = intake.specialInstructions;
  }

  const lines = [
    // Sin Markdown: el chat muestra los mensajes del usuario como texto plano.
    p.caseLabels[intake.caseType],
    '',
    ...rows.map(([label, value]) => `- ${label}: ${value}`),
    '',
    m.requests[intake.caseType],
  ];

  const free = freeText?.trim();
  if (free) {
    const shown =
      free.length > FREE_TEXT_MAX_CHARS ? `${free.slice(0, FREE_TEXT_MAX_CHARS)}… ${m.trimmed}` : free;
    lines.push('', `${m.freeText}: ${shown}`);
  }

  return lines.join('\n');
}
