'use client';

import { useEffect, useCallback, useRef } from 'react';
import { XIcon } from '@/components/ui/icons';
import { useWorkspace } from '@/context/WorkspaceContext';
import { DianDefenseIntake } from './DianDefenseIntake';
import { TaxRefundIntake } from './TaxRefundIntake';
import { DueDiligenceIntake } from './DueDiligenceIntake';
import { FinancialIntelIntake } from './FinancialIntelIntake';
import { NiifReportIntake } from './NiifReportIntake';
import { GenericPipelineIntake } from './GenericPipelineIntake';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useLanguage } from '@/context/LanguageContext';
import { dict } from '@/lib/i18n/dictionaries';

export function IntakeModal() {
  const { intakeModalOpen, setIntakeModalOpen, activeCaseType } = useWorkspace();
  const { language } = useLanguage();
  const t = dict[language].intake;
  const modalRef = useRef<HTMLDivElement>(null);

  const handleClose = useCallback(() => {
    setIntakeModalOpen(false);
  }, [setIntakeModalOpen]);

  useFocusTrap(modalRef, intakeModalOpen, handleClose);

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (intakeModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [intakeModalOpen]);

  const renderIntakeForm = () => {
    switch (activeCaseType) {
      case 'general_chat':
        return null; // General chat skips intake
      case 'dian_defense':
        return <DianDefenseIntake />;
      case 'tax_refund':
        return <TaxRefundIntake />;
      case 'due_diligence':
        return <DueDiligenceIntake />;
      case 'financial_intel':
        return <FinancialIntelIntake />;
      case 'niif_report':
        return <NiifReportIntake />;
      // Los 6 restantes comparten formulario; su título y subtítulo, con la
      // cita normativa, viven en `intake.pipelines`.
      case 'tax_planning':
        return (
          <GenericPipelineIntake
            caseType="tax_planning"
            useCase="tax-planning"
            {...t.pipelines.tax_planning}
          />
        );
      case 'transfer_pricing':
        return (
          <GenericPipelineIntake
            caseType="transfer_pricing"
            useCase="transfer-pricing"
            {...t.pipelines.transfer_pricing}
          />
        );
      case 'business_valuation':
        return (
          <GenericPipelineIntake
            caseType="business_valuation"
            useCase="business-valuation"
            {...t.pipelines.business_valuation}
          />
        );
      case 'fiscal_audit_opinion':
        return (
          <GenericPipelineIntake
            caseType="fiscal_audit_opinion"
            useCase="fiscal-audit-opinion"
            {...t.pipelines.fiscal_audit_opinion}
          />
        );
      case 'tax_reconciliation':
        return (
          <GenericPipelineIntake
            caseType="tax_reconciliation"
            useCase="tax-reconciliation"
            {...t.pipelines.tax_reconciliation}
          />
        );
      case 'feasibility_study':
        return (
          <GenericPipelineIntake
            caseType="feasibility_study"
            useCase="feasibility-study"
            {...t.pipelines.feasibility_study}
          />
        );
      default:
        return null;
    }
  };

  if (!intakeModalOpen || !activeCaseType || activeCaseType === 'general_chat') return null;

  return (
    // Sin cierre al hacer clic en el fondo: el formulario tiene datos escritos y
    // archivos leídos. Se cierra con el botón, con Escape o al enviarlo.
    <div
      role="presentation"
      className="fixed inset-0 z-[100] flex items-stretch justify-center bg-black/50 md:items-center"
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="intake-modal-title"
        className="flex w-full flex-col overflow-hidden bg-n-0 shadow-e5 md:h-[min(860px,92vh)] md:w-[min(840px,calc(100vw-32px))] md:rounded-xl"
      >
        <div className="flex shrink-0 items-center justify-between gap-4 px-5 pb-1 pt-4 md:px-8 md:pt-6">
          <h2 id="intake-modal-title" className="font-heading text-2xl text-n-1000">
            {t.preview.caseLabels[activeCaseType]}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label={t.modal.close}
            className="flex h-10 w-10 items-center justify-center rounded-md text-n-700 hover:bg-n-100 hover:text-n-1000 focus-visible:outline-2 focus-visible:outline-gold-500"
          >
            <XIcon size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden" data-lenis-prevent>
          {renderIntakeForm()}
        </div>
      </div>
    </div>
  );
}
