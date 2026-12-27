// ---------------------------------------------------------------------------
// Submódulo 5: Optimización de Dividendos
// ---------------------------------------------------------------------------
// Refactor outcome-first GPT-5.4 con `callFinancialAgent` +
// `DividendOptimizationReportSchema` + `MODELS_CONFIG.dividendOptimizer`.
//
// Art. 36-3 E.T. derogado por Ley 2277/2022 art. 96: capitalizar tributa como
// distribuir. `enforceDividend` iguala la carga del socio y el validador C1.6
// lo comprueba (auditoría 2026-09, tributario-calc-01).
// ---------------------------------------------------------------------------

import { callFinancialAgent } from '../../agents/runtime';
import { MODELS, MODELS_CONFIG } from '@/lib/config/models';
import { buildDividendOptimizerPrompt } from '../prompts/dividend-optimizer.prompt';
import { extractSurvivalAnchors, buildAnchorBlock } from '../lib/extract-totals';
import { enforceDividend } from '../lib/deterministic-survival';
import { DividendOptimizationReportSchema } from '../../contracts/escudo-survival';
import type { SurvivalAgentInput, DividendOptimizerResult } from '../types';

export async function runDividendOptimizer(
  input: SurvivalAgentInput,
): Promise<DividendOptimizerResult> {
  const anchors = extractSurvivalAnchors(input.preprocessed);
  const anchorBlock = buildAnchorBlock(anchors);

  const company = input.company ?? {};
  const nitContext = company.nit
    ? `${company.name ?? 'empresa'} (NIT ${company.nit})`
    : undefined;

  const userContent = [
    'Calcula los tres escenarios de distribucion de dividendos sobre los totales vinculantes:',
    '',
    anchorBlock,
    '',
    input.instructions ? `INSTRUCCIONES ADICIONALES:\n${input.instructions}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const { json } = await callFinancialAgent({
    agentName: 'escudo-survival-dividend',
    model: MODELS.FINANCIAL_PIPELINE,
    schema: DividendOptimizationReportSchema,
    system: buildDividendOptimizerPrompt(input.language, undefined, nitContext, input.preprocessed.primary.period),
    userContent,
    ...MODELS_CONFIG.dividendOptimizer,
  });

  // Art. 36-3 derogado: capitalizar = distribuir para el socio (tributario-calc-01).
  return enforceDividend(json as DividendOptimizerResult, input.preprocessed.primary.period);
}
