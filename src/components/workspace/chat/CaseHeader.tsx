import { dict } from '@/lib/i18n/dictionaries';

type CaseLabels = (typeof dict)['es']['intake']['preview']['caseLabels'];

const CASE_BY_USE_CASE: Record<string, keyof CaseLabels> = {
  general: 'general_chat',
  'dian-defense': 'dian_defense',
  'tax-refund': 'tax_refund',
  'due-diligence': 'due_diligence',
  'financial-intelligence': 'financial_intel',
  'tax-planning': 'tax_planning',
  'transfer-pricing': 'transfer_pricing',
  'business-valuation': 'business_valuation',
  'fiscal-audit-opinion': 'fiscal_audit_opinion',
  'tax-reconciliation': 'tax_reconciliation',
  'feasibility-study': 'feasibility_study',
};

/** Nombre del caso, igual al de la pantalla «Caso nuevo». */
export function caseName(useCase: string, language: 'es' | 'en'): string {
  const key = CASE_BY_USE_CASE[useCase];
  return key ? dict[language].intake.preview.caseLabels[key] : useCase;
}

export function CaseHeader({ useCase, language }: { useCase: string; language: 'es' | 'en' }) {
  return (
    <h1 className="font-heading leading-display text-3xl text-n-1000 md:text-4xl">
      {caseName(useCase, language)}
    </h1>
  );
}
