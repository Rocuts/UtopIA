'use client';

import { Button } from '@/components/ui/Button';
import { phaseFailureAction, phaseFailureCopy, type PhaseFailure } from './phase-failure';

const COPY = {
  es: {
    retry: {
      niif: 'Reintentar',
      strategy: 'Reintentar indicadores y proyecciones',
      governance: 'Reintentar acta y cumplimiento',
    },
    changeFile: 'Cambiar el archivo',
    changeData: 'Cambiar los datos',
    review: 'Revisar el balance',
    closeReview: 'Cerrar la revisión',
    previous: 'Ver el informe anterior',
    ready: 'Ver lo que ya está listo',
  },
  en: {
    retry: {
      niif: 'Try again',
      strategy: 'Retry ratios and projections',
      governance: 'Retry minutes and compliance',
    },
    changeFile: 'Change the file',
    changeData: 'Change the data',
    review: 'Review the trial balance',
    closeReview: 'Close the review',
    previous: 'See the previous report',
    ready: 'See what is ready',
  },
} as const;

export interface PhaseFailureNoticeProps {
  failure: PhaseFailure;
  language: 'es' | 'en';
  /** La revisión del balance está abierta debajo del aviso. */
  reviewOpen: boolean;
  onRetry: () => void;
  onChangeData: () => void;
  onToggleReview: () => void;
  /**
   * Abre el informe guardado: el anterior si falló la primera etapa; el de esta
   * corrida, con las partes listas, si falló una posterior. `null` si no hay.
   */
  onShowReport: (() => void) | null;
}

/** Por qué se detuvo una etapa del informe, qué quedó listo y qué hacer. */
export function PhaseFailureNotice({
  failure,
  language,
  reviewOpen,
  onRetry,
  onChangeData,
  onToggleReview,
  onShowReport,
}: PhaseFailureNoticeProps) {
  const t = COPY[language];
  const { progress, message, items, accountsLabel, accounts } = phaseFailureCopy(failure, language);
  const action = phaseFailureAction(failure);
  const first = failure.phase === 'niif';

  return (
    // `role="alert"`: la corrida tarda minutos y un lector de pantalla debe
    // enterarse de que se detuvo.
    <div role="alert" className="mt-6 bg-notice px-4 py-3 text-sm text-n-1000">
      {progress && <p className="mb-2 max-w-3xl leading-body">{progress}</p>}
      <p className="max-w-3xl leading-body">{message}</p>
      {items.length > 0 && (
        <ul className="mt-2 max-w-3xl list-disc space-y-1 pl-5">
          {items.map((item, i) => (
            <li key={`${i}-${item.slice(0, 40)}`} className="whitespace-pre-wrap break-words">
              {item}
            </li>
          ))}
        </ul>
      )}
      {accounts.length > 0 && (
        <>
          <p className="mt-3">{accountsLabel}</p>
          <ul className="mt-1 max-w-3xl list-disc space-y-1 pl-5">
            {accounts.map((account, i) => (
              <li key={`${i}-${account.slice(0, 40)}`} className="break-words">
                {account}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2 empty:hidden">
        {action === 'retry' && <Button onClick={onRetry}>{t.retry[failure.phase]}</Button>}
        {(action === 'fix' || (action === 'retry' && first)) && (
          <Button
            variant={action === 'fix' && !reviewOpen ? 'primary' : 'secondary'}
            onClick={onChangeData}
          >
            {failure.kind === 'size' || (failure.kind === 'balance' && first)
              ? t.changeFile
              : t.changeData}
          </Button>
        )}
        {failure.kind === 'balance' && first && (
          <Button
            variant="secondary"
            onClick={onToggleReview}
            aria-expanded={reviewOpen}
            aria-controls="repair-chat-panel"
          >
            {reviewOpen ? t.closeReview : t.review}
          </Button>
        )}
        {onShowReport && (
          <Button variant={first ? 'ghost' : 'secondary'} onClick={onShowReport}>
            {first ? t.previous : t.ready}
          </Button>
        )}
      </div>
    </div>
  );
}
