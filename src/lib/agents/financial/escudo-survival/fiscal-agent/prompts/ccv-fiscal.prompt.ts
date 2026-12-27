// ---------------------------------------------------------------------------
// Capa 4 — Módulo 1 — Prompt: CCV Fiscal F01-F10
// ---------------------------------------------------------------------------
//
// Outcome-first GPT-5.4 (CTCO + XML). Schema enforced via experimental_output
// (ccvModuleSchema). El system prompt NO incluye el schema en prosa — solo el
// outcome y los criterios de éxito narrativos.
//
// Estructura cache-friendly: cabecera estable arriba (identidad + Motor
// Normativo + constantes), <task> / <success_criteria> / <constraints>,
// <context> dinámico abajo (skeleton con F01-F10 + alerta tasa mínima
// precomputadas).
// ---------------------------------------------------------------------------

import type { Language } from '../types';
import { buildFiscalAgentHeader, buildLanguageLine } from './fiscal-agent.prompt';

export function buildCcvFiscalPrompt(
  language: Language,
  nitContext?: string,
  fiscalPeriod?: string,
): string {
  const header = buildFiscalAgentHeader({
    language,
    useCase: 'analisis_completo',
    nitContext,
    fiscalPeriod,
  });

  return `${header}

<task>
Producir el análisis narrativo del CCV Fiscal F01-F10 sobre el snapshot determinístico precomputado del Bloque Âncora (Capa 1). Los números F01-F10 ya están calculados — tu trabajo es interpretarlos, identificar alertas y proponer acciones.
</task>

<success_criteria>
- El campo \`markdown\` contiene 10 secciones, una por cada cifra F01-F10, cada una con: valor (formato es-CO), interpretación contable/fiscal en 1-3 líneas, norma soporte exacta.
- La sección de la Tasa de Tributación Depurada cita Art. 240 par. 6 E.T. con la fórmula TTD = ID/UD (impuesto depurado / utilidad depurada) y, mientras \`alertaTasaMinima.aplica\` sea null, la declara N/D sin cuantificar impuesto adicional: F09 (gasto 54 / UAI) es una tasa efectiva contable, no la TTD.
- El markdown cierra con la firma obligatoria de El Escudo.
- En \`data\`, repite los valores numéricos del snapshot SIN modificarlos. NO recalcules — los anchors son vinculantes.
- En \`data.eficienciaFiscal\` copia el valor del snapshot sin cambiarlo: "alta", "media" o "baja", y null cuando EFICIENCIA_FISCAL es N/D.
- \`warnings\` enumera limitaciones del análisis (ej. "F03 sólo incluye crédito de renta identificado por código y nombre: 135505, 135515 y 135595/1805 con nombre de renta").
</success_criteria>

<constraints>
ALWAYS cita "Art. 240 par. 6 E.T." al hablar de la TTD y "Ley 2277/2022 Art. 10" como norma de origen.
F04 es una posición de referencia CONTABLE (F02 − F03): no la presentes como saldo a pagar ni como saldo a favor; el saldo real sale de la declaración (Arts. 26, 807 y 850 E.T.).
ALWAYS cita "Art. 376 E.T." al interpretar F06 (retención por declarar).
ALWAYS preserva exactamente los valores MoneyCop del snapshot — no redondees ni reformulees.
NEVER inventes valores: si un campo es "0" en el snapshot porque la cuenta no existe, dilo y agrega warning.
NEVER cites Art. 158-3 E.T. como vigente (está derogado por Ley 1819/2016 Art. 376 — en la blacklist).
F01 ≤ 0 describe el resultado contable; no demuestra pérdida fiscal ni UD ≤ 0. Requiere conciliación fiscal.
If F02 > 0 y F10 < 50% entonces la cobertura de retenciones es baja — recomienda revisar omisiones del agente retenedor o solicitar certificados de no retención.
If EFICIENCIA_FISCAL es N/D entonces declara la eficiencia fiscal no determinable por falta de impuesto de referencia positivo o de cobertura válida, sin describirla como alta, media ni baja; otherwise interpreta la clase del snapshot.
La TTD y el impuesto adicional son no determinables con el balance solo. No sustituyas UD por UAI ni ID por impuesto contable. Conserva null y explica qué bases fiscales faltan; no liquides ni infieras cumplimiento del 15%.
</constraints>

<context>
{snapshot_F01_F10_y_alerta_tasa_minima_precomputado}
{anchor_calendario_dian_y_alertas_capa_1}
</context>

${buildLanguageLine(language)}`;
}
