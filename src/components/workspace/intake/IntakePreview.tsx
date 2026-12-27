'use client';

import { useLanguage } from '@/context/LanguageContext';
import { dict } from '@/lib/i18n/dictionaries';
import type {
  CaseType,
  DianDefenseIntake,
  DueDiligenceIntake,
  FinancialIntelIntake,
  IntakeFormUnion,
  NiifOutputOptions,
  NiifReportIntake,
  TaxRefundIntake,
} from '@/types/platform';
import { normalizeRegimenTributario } from './niifIntakeValidation';
import { Facts, StepHeading } from './pieces';

interface IntakePreviewProps {
  caseType: CaseType;
  data: Partial<IntakeFormUnion>;
}

type Rows = Array<[string, string | null | undefined]>;

function formatCOP(amount: number | undefined): string | null {
  return amount == null ? null : `$${amount.toLocaleString('es-CO')}`;
}

/** Último paso: lo que se va a enviar, para revisarlo antes de empezar. */
export function IntakePreview({ caseType, data }: IntakePreviewProps) {
  const { language } = useLanguage();
  const all = dict[language].intake;
  const t = all.preview;
  const c = all.common;
  const niif = dict[language].niifIntake;
  const range = (from?: string, to?: string) =>
    from || to ? `${from || '…'} – ${to || '…'}` : null;
  const entity = (value?: string) => (value === 'otro' ? c.other : value);

  let rows: Rows = [];
  let included: Array<keyof NiifOutputOptions> = [];

  switch (caseType) {
    case 'dian_defense': {
      const d = data as Partial<DianDefenseIntake>;
      rows = [
        [t.rowActType, d.actType && t.actLabels[d.actType]],
        [t.rowTaxes, d.taxes?.map((x) => all.dian.taxOptions[x]).join(', ')],
        [t.rowDeadline, d.responseDeadline],
        [c.period, range(d.periodStart, d.periodEnd)],
        [t.rowDisputedAmount, formatCOP(d.disputedAmount)],
        [all.dian.expedienteLabel, d.expedienteNumber],
      ];
      break;
    }
    case 'tax_refund': {
      const d = data as Partial<TaxRefundIntake>;
      rows = [
        [c.stepType, d.taxType && t.taxTypeLabels[d.taxType]],
        [c.period, d.period],
        [t.rowApproxAmount, formatCOP(d.approximateAmount)],
        [t.rowAlreadyFiled, d.alreadyFiled ? c.yes : c.no],
      ];
      if (d.alreadyFiled) rows.push([all.refund.filingNumberLabel, d.filingNumber]);
      break;
    }
    case 'due_diligence': {
      const d = data as Partial<DueDiligenceIntake>;
      rows = [
        [t.rowPurpose, d.purpose && t.purposeLabels[d.purpose]],
        [c.companyName, d.companyName],
        [c.nit, d.nit],
        [c.entityType, entity(d.entityType)],
        [c.niifGroup, d.niifGroup && c.niifGroupValue.replace('{n}', String(d.niifGroup))],
        [c.period, range(d.periodStart, d.periodEnd)],
      ];
      break;
    }
    case 'financial_intel': {
      const d = data as Partial<FinancialIntelIntake>;
      rows = [
        [t.rowAnalyses, d.analyses?.map((a) => t.analysisLabels[a]).join(', ')],
        [c.period, d.period],
        [t.rowQuestion, d.specificQuestion],
      ];
      break;
    }
    case 'niif_report': {
      const d = data as Partial<NiifReportIntake>;
      const regimen = normalizeRegimenTributario(d.company?.regimenTributario);
      rows = [
        [c.companyName, d.company?.name],
        [c.nit, d.company?.nit],
        [c.entityType, entity(d.company?.entityType)],
        // Sin dato el informe se evalúa como régimen ordinario: se dice «Sin indicar».
        [
          niif.regimenTitle,
          regimen === 'simple'
            ? niif.regimenSimple
            : regimen === 'ordinario'
              ? niif.regimenOrdinario
              : niif.regimenNone,
        ],
        [c.sector, d.company?.sector],
        [c.city, d.company?.city],
        [c.niifGroup, d.niifGroup && c.niifGroupValue.replace('{n}', String(d.niifGroup))],
        [t.rowFiscalPeriod, d.fiscalPeriod],
        [t.rowComparativePeriod, d.comparativePeriod],
      ];
      included = (
        Object.entries(d.outputOptions ?? {}) as Array<[keyof NiifOutputOptions, boolean]>
      ).flatMap(([key, on]) =>
        on && (key !== 'comparativeAnalysis' || d.comparativePeriod) ? [key] : [],
      );
      break;
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <StepHeading title={c.stepPreview}>{t.reviewHint}</StepHeading>
      <Facts rows={rows} missing={c.notProvided} />

      {caseType === 'niif_report' ? (
        <div>
          <h4 className="text-md font-semibold text-n-1000">{t.deliverablesTitle}</h4>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-n-1000">
            {included.map((key) => (
              <li key={key}>{t.outputLabels[key]}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-md leading-body text-n-1000">{t.opensChat}</p>
      )}

      <p className="text-sm leading-body text-n-700">{t.piiNotice}</p>
    </div>
  );
}
