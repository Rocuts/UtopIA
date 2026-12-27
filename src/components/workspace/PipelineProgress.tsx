'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CheckIcon, CircleNotchIcon, WarningIcon } from '@/components/ui/icons';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { cn } from '@/lib/utils';
import type { PipelineState } from '@/types/platform';

type StageStatus = 'pending' | 'active' | 'done' | 'stopped' | 'failed';

const COPY = {
  es: {
    title: 'Preparando el informe NIIF',
    stoppedTitle: 'El informe no se completó',
    of: '{company}, periodo {period}.',
    leave: 'Puede ir a otra pantalla mientras termina. No cierre ni recargue la página.',
    elapsed: 'Tiempo transcurrido',
    stage: 'Etapa',
    status: 'Estado',
    time: 'Tiempo',
    log: 'Registro de la corrida ({n})',
    live: 'Etapa en curso: {stage}.',
    liveDone: 'Informe completo.',
    statuses: {
      pending: 'Pendiente',
      active: 'En curso',
      done: 'Lista',
      stopped: 'Detenida',
      failed: 'No se pudo hacer',
    },
    stages: {
      niif: 'Estados financieros y notas',
      strategy: 'Indicadores y proyecciones',
      governance: 'Acta y cumplimiento',
      assembly: 'Armado y comprobación del informe',
      audit: 'Revisión por especialidad',
      quality: 'Control de calidad del informe',
    },
    auditors: {
      niif: 'Contable NIIF',
      tributario: 'Tributaria',
      legal: 'Societaria',
      revisoria: 'Revisoría fiscal',
    },
    findings: (n: number) => (n === 1 ? '1 hallazgo' : `${n} hallazgos`),
    score: (grade: string, score?: number) =>
      score === undefined ? grade : `${grade}, ${score} de 100`,
  },
  en: {
    title: 'Preparing the IFRS report',
    stoppedTitle: 'The report was not completed',
    of: '{company}, period {period}.',
    leave: 'You can go to another screen while it finishes. Do not close or reload the page.',
    elapsed: 'Elapsed time',
    stage: 'Stage',
    status: 'Status',
    time: 'Time',
    log: 'Run log ({n})',
    live: 'Stage in progress: {stage}.',
    liveDone: 'Report complete.',
    statuses: {
      pending: 'Pending',
      active: 'In progress',
      done: 'Done',
      stopped: 'Stopped',
      failed: 'Could not be done',
    },
    stages: {
      niif: 'Financial statements and notes',
      strategy: 'Ratios and projections',
      governance: 'Minutes and compliance',
      assembly: 'Report assembly and checks',
      audit: 'Review by specialty',
      quality: 'Report quality control',
    },
    auditors: {
      niif: 'IFRS accounting',
      tributario: 'Tax',
      legal: 'Corporate law',
      revisoria: 'Statutory audit',
    },
    findings: (n: number) => (n === 1 ? '1 finding' : `${n} findings`),
    score: (grade: string, score?: number) =>
      score === undefined ? grade : `${grade}, ${score} out of 100`,
  },
} as const;

type StageKey = keyof (typeof COPY)['es']['stages'];

interface Stage {
  key: StageKey;
  status: StageStatus;
}

/** Etapas de la corrida con su estado, leídas de `PipelineState`. */
function readStages(state: PipelineState, audit: boolean, quality: boolean): Stage[] {
  const { mode, currentStage, completedStages } = state;
  const step = (n: 1 | 2 | 3): StageStatus => {
    if (completedStages.includes(n)) return 'done';
    if (currentStage !== n) return 'pending';
    return mode === 'running' ? 'active' : 'stopped';
  };
  const allWritten = [1, 2, 3].every((n) => completedStages.includes(n));
  const afterAssembly = mode === 'auditing' || mode === 'quality' || mode === 'complete';
  const assembly: StageStatus = afterAssembly
    ? 'done'
    : !allWritten
      ? 'pending'
      : mode === 'running'
        ? 'active'
        : 'stopped';
  const stages: Stage[] = [
    { key: 'niif', status: step(1) },
    { key: 'strategy', status: step(2) },
    { key: 'governance', status: step(3) },
    { key: 'assembly', status: assembly },
  ];
  if (audit) {
    stages.push({
      key: 'audit',
      status: state.phase2Error
        ? 'failed'
        : mode === 'auditing'
          ? 'active'
          : mode === 'quality' || mode === 'complete'
            ? 'done'
            : 'pending',
    });
  }
  if (quality) {
    stages.push({
      key: 'quality',
      status: state.phase3Error
        ? 'failed'
        : state.qualityGrade
          ? 'done'
          : mode === 'quality'
            ? 'active'
            : 'pending',
    });
  }
  return stages;
}

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

const secondsSince = (start: Date | string | number) =>
  Math.max(0, Math.round((Date.now() - new Date(start).getTime()) / 1000));

function StatusCell({ status, label }: { status: StageStatus; label: string }) {
  const Icon =
    status === 'active'
      ? CircleNotchIcon
      : status === 'done'
        ? CheckIcon
        : status === 'pending'
          ? null
          : WarningIcon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 whitespace-nowrap',
        status === 'pending' ? 'text-n-600' : 'text-n-1000',
        status === 'active' && 'font-medium',
      )}
    >
      {Icon && (
        <Icon
          size={16}
          aria-hidden="true"
          className={cn(
            'shrink-0',
            status === 'active' && 'animate-spin motion-reduce:animate-none',
            status === 'done' && 'text-success',
            (status === 'stopped' || status === 'failed') && 'text-danger',
          )}
        />
      )}
      {label}
    </span>
  );
}

export interface PipelineProgressProps {
  state: PipelineState;
  language: 'es' | 'en';
  company?: string;
  period?: string;
  /** Mensajes que el servidor va enviando; el último dice qué está haciendo. */
  messages: string[];
  /** Si la corrida pidió revisión por especialidad y control de calidad. */
  audit: boolean;
  quality: boolean;
  /** La corrida se detuvo con un error. */
  stopped: boolean;
  children?: ReactNode;
}

export function PipelineProgress({
  state,
  language,
  company,
  period,
  messages,
  audit,
  quality,
  stopped,
  children,
}: PipelineProgressProps) {
  const t = COPY[language];
  const stages = readStages(state, audit, quality);
  const running = state.mode === 'running' || state.mode === 'auditing' || state.mode === 'quality';
  const active = stages.find((s) => s.status === 'active');

  // Tiempos medidos en este navegador. El de una etapa sólo se muestra si se
  // vio empezar; si la persona vuelve a mitad de la corrida, queda en blanco.
  const [elapsed, setElapsed] = useState(() =>
    state.startedAt ? secondsSince(state.startedAt) : 0,
  );
  const [stageSeconds, setStageSeconds] = useState<Partial<Record<StageKey, number>>>({});
  const activeKey = active?.key;
  const mountedMidway = useRef(state.completedStages.length > 0 || state.mode !== 'running');

  useEffect(() => {
    if (!running) return;
    const measured = activeKey && !mountedMidway.current ? activeKey : null;
    mountedMidway.current = false;
    const began = Date.now();
    const tick = () => {
      if (state.startedAt) setElapsed(secondsSince(state.startedAt));
      if (measured) setStageSeconds((prev) => ({ ...prev, [measured]: secondsSince(began) }));
    };
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [running, activeKey, state.startedAt]);

  const auditors = Object.entries(t.auditors).map(([key, label]) => {
    const done = state.auditorsComplete.includes(key);
    const started = state.auditorsStarted.includes(key);
    const findings = state.auditFindings[key];
    const status = done ? 'done' : started ? 'active' : 'pending';
    return `${label}: ${done && findings !== undefined ? t.findings(findings) : t.statuses[status].toLowerCase()}`;
  });

  // Lo que se anuncia a lectores de pantalla: sin el cronómetro, que haría
  // releer la región cada segundo.
  const live = active
    ? t.live.replace('{stage}', t.stages[active.key])
    : state.mode === 'complete'
      ? t.liveDone
      : '';

  return (
    <section>
      <p role="status" aria-live="polite" className="sr-only">
        {live}
      </p>
      <SectionHeader
        titleAs="h1"
        title={stopped ? t.stoppedTitle : t.title}
        subtitle={
          <>
            {company && t.of.replace('{company}', company).replace('{period}', period || 'N/D')}{' '}
            {running && t.leave}
          </>
        }
      />
      {children}
      <div className="mt-8 overflow-x-auto">
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">{t.stage}</th>
              <th scope="col" className="w-28 sm:w-40">
                {t.status}
              </th>
              <th scope="col" className="cifra w-16 sm:w-24">
                {t.time}
              </th>
            </tr>
          </thead>
          <tbody>
            {stages.map(({ key, status }) => (
              <tr key={key} className={status === 'active' ? 'activa' : undefined}>
                <th scope="row">
                  <span className={cn('block', status === 'active' && 'font-medium')}>
                    {t.stages[key]}
                  </span>
                  {status === 'active' && key !== 'audit' && messages.length > 0 && (
                    <span className="mt-1 block max-w-xl text-n-700">
                      {messages[messages.length - 1]}
                    </span>
                  )}
                  {key === 'audit' && (status === 'active' || status === 'done') && (
                    <span className="mt-1 block text-n-700">
                      {auditors.map((line) => (
                        <span key={line} className="block">
                          {line}
                        </span>
                      ))}
                    </span>
                  )}
                  {key === 'quality' && state.qualityGrade && (
                    <span className="mt-1 block text-n-700">
                      {t.score(state.qualityGrade, state.qualityScore)}
                    </span>
                  )}
                </th>
                <td>
                  <StatusCell status={status} label={t.statuses[status]} />
                </td>
                <td className="cifra">
                  {stageSeconds[key] !== undefined ? clock(stageSeconds[key]) : ''}
                </td>
              </tr>
            ))}
            {state.startedAt && (
              <tr className="total">
                <th scope="row" colSpan={2}>
                  {t.elapsed}
                </th>
                <td className="cifra">{clock(elapsed)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {messages.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer py-2 text-n-700 hover:text-n-1000">
            {t.log.replace('{n}', String(messages.length))}
          </summary>
          <ol className="mt-1 max-w-3xl space-y-1 text-n-700">
            {messages.map((message, i) => (
              <li key={`${i}-${message.slice(0, 24)}`}>{message}</li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
