'use client';

import { Button } from '@/components/ui/Button';
import { Answer, CitedNorms, Turn } from './Conversation';
import { MessageActions } from './MessageActions';
import { formatTime } from './utils';
import type { ChatMessage } from '../types';

interface AssistantMessageProps {
  message: ChatMessage;
  language: 'es' | 'en';
  useCase: string;
  isStreaming?: boolean;
  canRegenerate: boolean;
  onRegenerate: () => void;
}

const COPY = {
  es: {
    failed: 'No se pudo completar la consulta',
    retry: 'Reintentar',
    risk: 'Riesgo',
    riskScore: '{level}, {score} de 100',
    levels: { bajo: 'Bajo', medio: 'Medio', alto: 'Alto', critico: 'Crítico' },
    severities: { bajo: 'bajo', medio: 'medio', alto: 'alto', critico: 'crítico' },
    factors: 'Factores',
    sanction: 'Cálculo de la sanción',
    norm: 'Norma',
    formula: 'Fórmula',
    explanation: 'Explicación',
    amount: 'Valor',
  },
  en: {
    failed: 'Could not complete the query',
    retry: 'Retry',
    risk: 'Risk',
    riskScore: '{level}, {score} out of 100',
    levels: { bajo: 'Low', medio: 'Medium', alto: 'High', critico: 'Critical' },
    severities: { bajo: 'low', medio: 'medium', alto: 'high', critico: 'critical' },
    factors: 'Factors',
    sanction: 'Penalty calculation',
    norm: 'Rule',
    formula: 'Formula',
    explanation: 'Explanation',
    amount: 'Amount',
  },
} as const;

export function AssistantMessage({
  message,
  language,
  useCase,
  isStreaming,
  canRegenerate,
  onRegenerate,
}: AssistantMessageProps) {
  const t = COPY[language];
  const content = typeof message.content === 'string' ? message.content : '';
  const time = <time dateTime={message.timestamp}>{formatTime(message.timestamp)}</time>;

  if (message.errorKind) {
    return (
      <Turn from="assistant" language={language} time={time}>
        <div role="alert" className="bg-notice px-4 py-3 text-sm">
          <p className="font-medium">{t.failed}</p>
          <p className="mt-1 leading-body">{content}</p>
          {message.onRetry && (
            <Button variant="secondary" className="mt-3" onClick={message.onRetry}>
              {t.retry}
            </Button>
          )}
        </div>
      </Turn>
    );
  }

  // Todavía no hay texto: el avance se muestra al final de la conversación.
  if (!content.trim()) return null;

  const { riskAssessment: risk, sanctionCalculation: sanction } = message;

  return (
    <Turn from="assistant" language={language} time={time}>
      <Answer>{content}</Answer>

      {sanction && (
        <table className="tabla mt-5">
          <caption className="pb-1 text-left text-sm font-medium text-n-1000">{t.sanction}</caption>
          <tbody>
            {(
              [
                [t.norm, sanction.article],
                [t.formula, sanction.formula],
                [t.explanation, sanction.explanation],
              ] as const
            ).map(([label, value]) => (
              <tr key={label}>
                <th scope="row" className="w-32 text-n-600">
                  {label}
                </th>
                <td>{value}</td>
              </tr>
            ))}
            <tr className="total">
              <th scope="row">{t.amount}</th>
              <td className="cifra">${sanction.amount.toLocaleString('es-CO')}</td>
            </tr>
          </tbody>
        </table>
      )}

      {risk && (
        <dl className="mt-5 grid grid-cols-[8rem_minmax(0,1fr)] border-t border-n-200 text-sm [&>*]:border-b [&>*]:border-n-200 [&>*]:py-2">
          <dt className="text-n-600">{t.risk}</dt>
          <dd className="font-medium">
            {t.riskScore
              .replace('{level}', t.levels[risk.level])
              .replace('{score}', String(risk.score))}
          </dd>
          {risk.factors.length > 0 && (
            <>
              <dt className="text-n-600">{t.factors}</dt>
              <dd>
                <ul className="space-y-1">
                  {risk.factors.map((factor, i) => {
                    const severity =
                      t.severities[factor.severity as keyof typeof t.severities] ?? factor.severity;
                    return (
                      <li key={i}>
                        {factor.description}
                        {severity && <span className="text-n-600"> ({severity})</span>}
                      </li>
                    );
                  })}
                </ul>
              </dd>
            </>
          )}
        </dl>
      )}

      {!isStreaming && (
        <>
          <CitedNorms text={content} language={language} webSearch={message.webSearchUsed} />
          <MessageActions
            message={message}
            language={language}
            useCase={useCase}
            canRegenerate={canRegenerate}
            onRegenerate={onRegenerate}
          />
        </>
      )}
    </Turn>
  );
}
