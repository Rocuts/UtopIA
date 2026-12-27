'use client';

/**
 * Análisis fiscal: formulario, avance y resultado de `POST /api/escudo/fiscal`
 * (hook `useFiscalAgentSSE`).
 */

import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { useDocumentExtraction } from '@/components/workspace/intake/useDocumentExtraction';
import { useLanguage } from '@/context/LanguageContext';
import { useFiscalAgentSSE } from '@/hooks/useFiscalAgentSSE';
import type { FiscalAgentMode } from '@/lib/agents/financial/escudo-survival/fiscal-agent';
import { cn } from '@/lib/utils';
import {
  CajaContingenciasSection,
  CcvSection,
  ConciliacionSection,
  DefensaDianSection,
  DevolucionesSection,
  PlaneacionSection,
  RiskSection,
  SynthesisSection,
} from './FiscalReport';
import { buildFiscalAgentStartInput, MODOS_CON_DEVOLUCION, parseSaldoDeclarado } from './fiscal-agent-form';
import { BalanceFile, Field, FIELD, readyBalance, RunError, RunProgress } from './run-ui';

const STAGES = [
  'preprocessing',
  'ccv',
  'risk_score',
  'conciliacion',
  'planeacion',
  'defensa_dian',
  'devoluciones',
  'supervivencia',
  'synthesis',
  'validation',
] as const;

const MODES: readonly FiscalAgentMode[] = ['full', 'quick', 'defensa_dian', 'devolucion', 'supervivencia'];

export function FiscalAgentPanel() {
  const { t, language } = useLanguage();
  const { state, start, abort, reset } = useFiscalAgentSSE();
  const extraction = useDocumentExtraction();

  const [companyName, setCompanyName] = useState('');
  const [companyNit, setCompanyNit] = useState('');
  const [instructions, setInstructions] = useState('');
  const [dianText, setDianText] = useState('');
  const [mode, setMode] = useState<FiscalAgentMode>('full');
  // Saldo a favor liquidado en el Formulario 110 (pesos es-CO → centavos MoneyCop).
  const [saldoDeclarado, setSaldoDeclarado] = useState('');

  const fiscal = t.elite.areas.escudo.fiscalAgent;
  const form = t.elite.areas.escudo.companyForm;
  const rawData = readyBalance(extraction.state);
  const showSaldo = MODOS_CON_DEVOLUCION.includes(mode);
  const saldoInvalido = showSaldo && !parseSaldoDeclarado(saldoDeclarado).ok;

  const run = () => {
    const input = buildFiscalAgentStartInput({
      rawData,
      mode,
      companyName,
      companyNit,
      language,
      instructions,
      dianText,
      saldoDeclarado,
    });
    if (input) start(input);
  };

  const restart = () => {
    reset();
    extraction.reset();
    setInstructions('');
    setDianText('');
    setSaldoDeclarado('');
  };

  if (state.status === 'submitting' || state.status === 'streaming') {
    return (
      <div className="mt-8">
        <RunProgress
          title={fiscal.analyzing}
          stages={STAGES.map((key) => ({ key, label: fiscal.stages[key] }))}
          events={state.status === 'streaming' ? state.progress : []}
          cancelLabel={fiscal.cancel}
          onCancel={abort}
        />
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="mt-8">
        <RunError
          title={fiscal.errorTitle}
          error={state.error}
          reasonsTitle={fiscal.blockedReasonsTitle}
          reasons={state.reasons}
          retryLabel={fiscal.runAgain}
          onRetry={restart}
        />
      </div>
    );
  }

  if (state.status === 'done') {
    const { report } = state;
    const { cards } = fiscal;
    return (
      <div className="mt-8">
        <SynthesisSection report={report} t={fiscal} language={language} />
        <CcvSection data={report.ccv} t={cards.ccv} language={language} />
        <RiskSection data={report.riskScore} t={cards.riskScore} language={language} />
        {report.conciliacion && (
          <ConciliacionSection data={report.conciliacion} t={cards.conciliacion} language={language} />
        )}
        {report.planeacion && <PlaneacionSection data={report.planeacion} t={cards.planeacion} language={language} />}
        {report.defensaDian && (
          <DefensaDianSection data={report.defensaDian} t={cards.defensaDian} language={language} />
        )}
        {report.devoluciones && (
          <DevolucionesSection data={report.devoluciones} t={cards.devoluciones} language={language} />
        )}
        {report.supervivencia?.data.activo && (
          <CajaContingenciasSection data={report.supervivencia} t={fiscal.survival} language={language} />
        )}
        <div className="border-t border-n-300 pt-6">
          <Button variant="secondary" onClick={restart}>
            {fiscal.runAgain}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="mt-8 max-w-3xl space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        run();
      }}
    >
      <BalanceFile id="fiscal-balance" extraction={extraction} />

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-n-1000">{fiscal.selectMode}</legend>
        <div className="border-t border-n-200">
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                'grid min-h-11 w-full gap-x-6 border-b border-n-200 px-3 py-2.5 text-left text-sm sm:grid-cols-[12rem_minmax(0,1fr)]',
                'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gold-500',
                mode === m ? 'bg-selected' : 'hover:bg-n-50',
              )}
            >
              <span className="font-semibold text-n-1000">{fiscal.modes[m]}</span>
              <span className="text-n-700">{fiscal.modeHelp[m]}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {mode === 'defensa_dian' && (
        <Field id="fiscal-dian-text" label={fiscal.dianText.label}>
          <textarea
            id="fiscal-dian-text"
            rows={6}
            value={dianText}
            onChange={(e) => setDianText(e.target.value)}
            placeholder={fiscal.dianText.placeholder}
            className={cn(FIELD, 'resize-y py-2')}
          />
        </Field>
      )}

      {showSaldo && (
        <Field id="fiscal-saldo-declarado" label={fiscal.saldoDeclarado.label}>
          <input
            id="fiscal-saldo-declarado"
            type="text"
            inputMode="decimal"
            value={saldoDeclarado}
            onChange={(e) => setSaldoDeclarado(e.target.value)}
            placeholder={fiscal.saldoDeclarado.placeholder}
            aria-invalid={saldoInvalido}
            aria-describedby="fiscal-saldo-declarado-help"
            className={cn(FIELD, 'h-10 max-w-xs tabular-nums')}
          />
          <p id="fiscal-saldo-declarado-help" className="mt-1.5 text-sm leading-body text-n-700">
            {saldoInvalido ? (
              <span className="text-danger" role="alert">
                {fiscal.saldoDeclarado.invalid}
              </span>
            ) : (
              fiscal.saldoDeclarado.help
            )}
          </p>
        </Field>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="fiscal-company-name" label={form.name}>
          <input
            id="fiscal-company-name"
            type="text"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className={cn(FIELD, 'h-10')}
          />
        </Field>
        <Field id="fiscal-company-nit" label={form.nit}>
          <input
            id="fiscal-company-nit"
            type="text"
            value={companyNit}
            onChange={(e) => setCompanyNit(e.target.value)}
            className={cn(FIELD, 'h-10 tabular-nums')}
          />
        </Field>
        <Field id="fiscal-instructions" label={fiscal.instructions.label} className="sm:col-span-2">
          <textarea
            id="fiscal-instructions"
            rows={2}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder={fiscal.instructions.placeholder}
            className={cn(FIELD, 'resize-y py-2')}
          />
        </Field>
      </div>

      <Button type="submit" disabled={!rawData.trim() || saldoInvalido}>
        {fiscal.runButton}
      </Button>
    </form>
  );
}
