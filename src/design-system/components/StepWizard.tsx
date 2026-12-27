'use client';

import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';
import { dict } from '@/lib/i18n/dictionaries';

export interface WizardStep {
  id: string;
  label: string;
  isValid: boolean;
  component: React.ReactNode;
}

interface StepWizardProps {
  steps: WizardStep[];
  currentStep: number;
  onNext: () => void;
  onBack: () => void;
  onSubmit: () => void;
  submitLabel?: string;
  className?: string;
}

/** Formulario por pasos: los pasos arriba, un solo paso a la vez y la acción abajo. */
export function StepWizard({
  steps,
  currentStep,
  onNext,
  onBack,
  onSubmit,
  submitLabel,
  className,
}: StepWizardProps) {
  const { language } = useLanguage();
  const t = dict[language].intake.wizard;
  const isLast = currentStep === steps.length - 1;
  const current = steps[currentStep];

  return (
    <div className={cn('flex h-full flex-col', className)}>
      <nav aria-label={t.navLabel} className="shrink-0 border-b border-n-200 px-5 md:px-8">
        <ol className="flex gap-6 overflow-x-auto text-sm">
          {steps.map((step, i) => (
            <li
              key={step.id}
              aria-current={currentStep === i ? 'step' : undefined}
              aria-label={t.stepAria
                .replace('{n}', String(i + 1))
                .replace('{label}', step.label)
                .replace(
                  '{state}',
                  i < currentStep
                    ? t.stateDone
                    : i === currentStep
                      ? t.stateCurrent
                      : t.statePending,
                )}
              className={cn(
                '-mb-px whitespace-nowrap border-b-2 py-3',
                i === currentStep
                  ? 'border-gold-500 font-medium text-n-1000'
                  : 'border-transparent text-n-700',
              )}
            >
              {i + 1}. {step.label}
            </li>
          ))}
        </ol>
      </nav>

      {/* data-lenis-prevent: el asistente vive en un diálogo fijo; sin este
          atributo Lenis se queda con la rueda del mouse. La llave abre cada paso desde arriba. */}
      <div
        key={current.id}
        data-lenis-prevent
        className="styled-scrollbar min-h-0 flex-1 overflow-y-auto px-5 py-6 md:px-8"
      >
        {current.component}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-n-200 px-5 py-4 md:px-8">
        <Button variant="ghost" onClick={onBack} disabled={currentStep === 0}>
          {t.back}
        </Button>
        <Button onClick={isLast ? onSubmit : onNext} disabled={!current.isValid}>
          {isLast ? (submitLabel ?? t.submit) : t.next}
        </Button>
      </div>
    </div>
  );
}
