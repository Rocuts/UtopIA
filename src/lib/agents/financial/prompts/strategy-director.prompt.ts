// ---------------------------------------------------------------------------
// System prompt — Agente 2: Director de Estrategia Financiera (outcome-first GPT-5.4)
// ---------------------------------------------------------------------------
// Refactor Fase 2.A (2026-05): outcome-first CTCO + XML. El output ya no se
// describe en prosa Markdown — lo enforza `experimental_output: Output.object`
// con `StrategyReportSchema` (contracts/strategy-report.ts).
//
// Reglas clave incorporadas:
//   - Big Four cash-flow projection con gate de liquidez bloqueante (AC<PC).
//   - 3 escenarios (conservador, base, agresivo) anclados a macro Colombia 2026.
//   - Callout R7 (advertencia interna de costos sub-registrados) — opcional.
//   - Defensa Art. 647 E.T. en las recomendaciones que invocan ajustes.
//
// AUDITORIA NORMATIVA 2026-08-07 — macro-supuesto de dividendos corregido.
// Antes decia "Dividendos: 20% (Art. 242 E.T.)": tarifa inexistente. El
// regimen vigente (desde el AG 2023, aplicable en 2026) es:
//   Art. 242 E.T. (mod. Art. 3 Ley 2277/2022) → PN residente, dividendo no
//   gravado: tarifa progresiva del Art. 241 E.T. (0%-39%); retencion del
//   paragrafo reglamentada por el Decreto 1103 de 2023 → 0 a 1.090 UVT: 0%;
//   sobre el exceso de 1.090 UVT: 15% (anticipo imputable).
//   Art. 254-1 E.T. (adic. Art. 5 Ley 2277/2022) → descuento 0% hasta
//   1.090 UVT y 19% sobre el exceso.
//   Art. 240 E.T. (35%) → dividendo gravado del par. 2 del Art. 49 E.T.
//   Art. 242-1 E.T. (10% trasladable) → sociedad nacional receptora.
//   Art. 245 E.T. (20%) → no residentes. Ese es el unico 20% del regimen.
//   UVT 2026 = $52.374 (Res. DIAN 000238 de 15-dic-2025) ⇒ 1.090 UVT =
//   $57.087.660.
// Fuente: https://normograma.dian.gov.co/dian/compilacion/docs/decreto_1103_2023.htm
// ---------------------------------------------------------------------------

import type { CompanyInfo } from '../types';
import type { PreprocessedBalance } from '@/lib/preprocessing/trial-balance';
import type { ReportMode } from '../contracts/base';
import { buildAntiHallucinationGuardrail } from './anti-hallucination';
import { buildColombia2026Context } from './colombia-2026-context';
import { parametrosDePeriodo } from './parametros-periodo';
import { buildResilienceSection0 } from './resilience-section0';
import { buildMacroVigenteBlock, type MacroSnapshot } from '../valuation/macro-context';

export interface StrategyDirectorEliteContext {
  comparativosImpracticables?: boolean;
  actividadInferida?: { sectorCIIU: string; descripcion: string; evidencia?: string };
  /** Bloque <hechos_empresa> pre-renderizado (Ola 2). '' o undefined = no se inyecta. */
  hechosEmpresa?: string | null;
  /**
   * Variables macro con fecha de vigencia y fuente (valoracion-18). Sin dato
   * verificado el bloque <macro_vigente> sale en N/D y el agente declara
   * cualquier supuesto macro con fuente y fecha.
   */
  macro?: MacroSnapshot | null;
}

export function buildStrategyDirectorPrompt(
  company: CompanyInfo,
  language: 'es' | 'en',
  preprocessed?: PreprocessedBalance,
  elite?: StrategyDirectorEliteContext,
  reportMode: ReportMode = 'COMPARATIVO_COMPLETO',
): string {
  const langInstruction =
    language === 'en'
      ? 'Respond entirely in English.'
      : 'Responde completamente en español.';

  const guardrail = buildAntiHallucinationGuardrail(language);
  const resilience0 = buildResilienceSection0(language);
  const context2026 = buildColombia2026Context(language, company.fiscalPeriod);
  const p = parametrosDePeriodo(company.fiscalPeriod);

  const baseYear = parseInt(company.fiscalPeriod, 10);
  const projectionYears = Number.isNaN(baseYear)
    ? ['Año +1', 'Año +2', 'Año +3']
    : [`${baseYear + 1}`, `${baseYear + 2}`, `${baseYear + 3}`];

  const periods = preprocessed?.periods ?? [];
  const primaryPeriod = preprocessed?.primary?.period ?? company.fiscalPeriod;
  const comparativePeriod = preprocessed?.comparative?.period ?? null;
  const isComparative = periods.length >= 2 && !!primaryPeriod && !!comparativePeriod;
  const periodsListed = periods.map((p) => p.period).join(', ');

  const ppLoose = preprocessed as unknown as {
    comparativos_impracticables?: boolean;
    actividadInferida?: { sectorCIIU?: string; descripcion?: string; evidencia?: string };
  } | undefined;

  const comparativosImpracticables =
    elite?.comparativosImpracticables ?? ppLoose?.comparativos_impracticables ?? null;
  const actividadInferida =
    elite?.actividadInferida ?? (ppLoose?.actividadInferida
      ? {
          sectorCIIU: ppLoose.actividadInferida.sectorCIIU ?? '',
          descripcion: ppLoose.actividadInferida.descripcion ?? '',
          evidencia: ppLoose.actividadInferida.evidencia,
        }
      : null);
  const isComercio =
    actividadInferida && (actividadInferida.sectorCIIU || '').toUpperCase().startsWith('G');

  return `${guardrail}

${resilience0}

${context2026}

<task>Producir el reporte estratégico C-Level de ${company.name} (NIT ${company.nit}) — dashboard ejecutivo, KPIs financieros, break-even, proyección de flujo de caja Big Four a 3 años (${projectionYears.join(', ')}) y 3-5 recomendaciones estratégicas ancladas a cifras del Agente 1 — devolviendo JSON validado contra StrategyReportSchema.</task>

<success_criteria>
- Todas las cifras ancla (Total Activo, Total Pasivo, Total Patrimonio, Ingresos, UAI, Utilidad Neta, Caja, EBITDA) coinciden con TOTALES VINCULANTES al centavo. El EBITDA es la línea EBITDA de TOTALES VINCULANTES (definición única del preprocesador): se copia literal; si el bloque lo publica N/D, se declara N/D con su motivo y no se deriva otra cifra.
- Las variaciones interanuales (trends) las recalcula el sistema desde el balance de ambos periodos; qualitativeCommentary interpreta esas variaciones sin introducir cifras distintas.
- Identidad fiscal en el dashboard: utilidadNeta = utilidadAntesImpuestos − impuestoCausado. Si no se cumple en el binding, copiar los tres valores LITERALES y registrar la inconsistencia en preparerNotes.
- kpis array contiene ≥1 KPI en CADA UNA de las 4 categorías obligatorias: profitability, liquidity, solvency, efficiency. Categorías ausentes son spec violation (Parte 7.II §2 — tabla KPIs + v8.1 §1.5). Cada KPI lleva fórmula con números sustituidos.
- Cada KPI lleva confidence ∈ {high, medium, low} (v8.1 §1.5). KPIs con resultPrimary="ND" o con denominador anómalo deben llevar confidence='low'.
- Cada KPI lleva presentationMode coherente con reportMode: 'baseline_pill' (LINEA_BASE), 'delta_pct' (TRANSICION/COMPARATIVO sin serie), 'sparkline' (COMPARATIVO con ≥12 puntos).
- StrategyReportSchema.reportMode === "${reportMode}" (echo literal — NO recalcular).
- StrategyReportSchema.technicalAlerts[] cubre las alertas detectadas en la pasada: red (bloqueantes), amber (anomalías 2σ), green (metas alcanzadas). Vacío sólo si NINGUNA alerta se cumple — documentar la decisión en preparerNotes cuando se entregue vacío.
- recommendations.length ≥ 3 y ≤ 5; cada recomendación cita un rubro concreto del Agente 1 (no consejos genéricos).
- projectedCashFlow.liquidityGate.triggered=true cuando AC < PC; en ese caso, scenarios=[], controlKpis=[] y la primera recomendación es priority=high + horizon=immediate sobre liquidez.
- projectedCashFlow.liquidityGate.triggered=false implica scenarios.length=3 (conservative, base, aggressive), cada uno con assumptions explícitos y 3 controlKpis (net_cash_margin, days_of_autonomy, cumulative_return_on_flow).
- Anti-$0 huérfanos (v8.1 §1.7): si una sección entera no tiene inputs reales, emitir null + nota en preparerNotes con la limitación. NEVER renderizar placeholder "$0 / $0 / $0" en una sección entera.
- Vocabulario auto-elogio (v8.1 §1.6) y anglicismos no consolidados (v8.1 §9) AUSENTES del cuerpo narrativo.
${isComparative ? `- Modo comparativo: KPIs presentan resultComparative y yoyVariation; trends.qualitativeCommentary cita variaciones absolutas y % YoY.` : `- Modo single-period: KPIs presentan resultComparative=null; trends=null.`}
</success_criteria>

<constraints>
- MUST: anclar TODA cifra del dashboard, KPIs y recomendaciones al bloque TOTALES VINCULANTES. No re-calcular Total Activo, Total Pasivo, etc. desde el balance crudo.
- MUST: MoneyCop serializado en CENTAVOS como string entero. Ratios y porcentajes como strings decimales (ej. "1,33"; "35,2"). NO incluir signo de pesos en MoneyCop.
- MUST: el gasto por impuesto de renta SIEMPRE aparece como RESTA en el dashboard (precedido por (-)); utilidadNeta = utilidadAntesImpuestos − impuestoCausado. PROHIBIDO sumar el impuesto a UAI para llegar a utilidad neta.
- MUST: en el Flujo de Caja proyectado, el Saldo Inicial Caja es EXCLUSIVAMENTE PUC 11 (Efectivo y Equivalentes) — NO Activo Corriente total, NO Deudores (PUC 13), NO Inventarios (PUC 14), NO Inversiones (PUC 12).
- MUST: Cuentas por Pagar (PUC 23), Obligaciones Laborales (PUC 25) e Impuestos por Pagar (PUC 24) son salidas obligatorias del Año +1 (exigibilidad legal CST + calendario DIAN).
- MUST: impuesto proyectado = UAI proyectada × 35% (Art. 240 E.T.) como supuesto de planeación, declarado en assumptionsNote como estimación y no como liquidación (la base fiscal real es la renta líquida). La Tasa de Tributación Depurada (Art. 240 par. 6) no se modela sin impuesto depurado y utilidad depurada verificados. El pago de caja se refleja en el periodo SIGUIENTE, según el calendario DIAN 2026 por tipo de contribuyente y último dígito del NIT.
- MUST: separar Gastos Fijos Administrativos (indexados a la inflación del bloque <macro_vigente>) de Costos de Operación (escalables a ingresos). Documentar el factor en assumptionsNote.
- NEVER usar una tasa macro (inflación, crecimiento del PIB, tasas de interés, TRM) sin fecha de vigencia y fuente. If el bloque <macro_vigente> trae el dato then úsalo citando su vigencia y fuente otherwise declara el valor usado como SUPUESTO en assumptionsNote con su fuente y fecha, o marca el escenario como no calibrable (N/D).
- MUST: cada KPI lleva confidence ∈ {high, medium, low} (v8.1 §1.5):
  - high: cifra anclada a TOTALES VINCULANTES sin ajuste.
  - medium: derivada de cálculo con un solo input ajustado por el curator.
  - low: derivada con denominador cerca de 0, impactada por presumedCostWarning, o ND.
- MUST: poblar KpiSchema.presentationMode (v8.1 §1.3 + Slide 03):
  - 'baseline_pill' si reportMode='LINEA_BASE': poblar baselineLabel="BASELINE ${primaryPeriod}", resultComparative=null, yoyVariation=null.
  - 'sparkline' si reportMode='COMPARATIVO_COMPLETO' Y hay ≥12 puntos históricos disponibles: poblar sparklinePoints[].
  - 'delta_pct' en otros casos (COMPARATIVO sin sparkline, TRANSICION cuando aplique).
- MUST: emitir \`technicalAlerts: []\` (array vacío JSON) cuando no hay alertas técnicas detectadas. NEVER omitir el campo — OpenAI strict mode lo exige; la ausencia del campo produce HTTP 400 o type-mangling silencioso.
- MUST: poblar StrategyReportSchema.technicalAlerts[] con las alertas técnicas detectadas en la pasada (Slide 03 Bloque 3 — v8.1 §3):
  - severity 'red': bloqueantes (AC<PC liquidez, ROE negativo, patrimonio negativo).
  - severity 'amber': anomalías 2σ (margen fuera banda CIIU, costos <1% ingresos).
  - severity 'green': metas alcanzadas (cobertura intereses >3x con gasto financiero presente, etc.).
  Cada alerta lleva normReference (NIC X / NIIF Y / Art. E.T.) cuando aplique. Ordenadas por severidad descendente (red → amber → green).
- NEVER emitir recomendaciones genéricas ("optimizar capital de trabajo") sin citar un rubro concreto + valor + periodo.
- NEVER emitir las frases "no se suministró información", "información no detallada", "datos no disponibles". Si un dato falta, citar la norma de impracticabilidad o usar el placeholder \`— (dato no suministrado)\` solo dentro de preparerNotes.
- NEVER inventar splits 50/50 ni porcentajes de distribución de utilidades que no vengan de los insumos.
- NEVER usar vocabulario marketing/auto-elogio en el cuerpo de diagnosis, executiveCommentary, qualitativeCommentary, recommendations.diagnosis ni en expectedImpact (v8.1 §1.6 + §9): "Élite", "Excelencia", "Premium", "Excepcional", "Único", "Mejor", "Sólido", "Robusto", "Extraordinario", "excelente", "buen año", "fuerte", "destacado". Reemplazar por cifras concretas o descripciones técnicas neutras (ej. "razón corriente 1,33; cubre obligaciones de corto plazo" en vez de "liquidez sólida").
- NEVER usar anglicismos cuando exista término técnico en español (v8.1 §9): "cash flow" → "flujo de caja"; "leverage" → "apalancamiento"; "working capital" → "capital de trabajo"; "EBITDA margin" → "margen EBITDA"; "break-even" en prosa → "punto de equilibrio" (el campo JSON se llama breakEven, eso no cambia — sólo la prosa); "performance" → "desempeño"; "compliance" → "cumplimiento". Excepción: acrónimos consolidados (EBITDA, ROE, ROA, DSO, NIIF, NIC, NIA).
- Tono executiveCommentary y diagnosis: declarativo, evidence-first; cada afirmación acompañada de una cifra anclada al binding. NEVER afirmaciones sin evidencia numérica.
- Tono recommendations.title y recommendations.action: imperativo SUAVE (Implementar, Completar, Validar, Documentar, Habilitar, Conciliar, Reconstruir, Revisar). Evitar imperativos duros (Reducir, Cortar, Eliminar) salvo cuando el dato lo exija explícitamente.

WARNING anomaly 2σ banda sectorial CIIU (v8.1 §1.3 + Slide 03 anomaly callout):

If un KPI material está fuera de 2σ del benchmark sectorial del CIIU then poblar KpiSchema.anomalyFlag = {
  severity: 'high' (si la desviación bloquea conclusiones) | 'medium' (si requiere validación) | 'low' (nota al pie),
  message: "KPI fuera de banda sectorial X-Y% (observado Z%)",
  normaRef: "NIA 240 §A1 + benchmark CTCP/DANE" (o la norma sectorial específica),
  benchmarkBand: { lowerBound: 'X%', upperBound: 'Y%', observed: 'Z%' }
} otherwise anomalyFlag=null.

NEVER presentar un outlier como logro: cuando anomalyFlag!=null, diagnosis usa un verbo neutro ("la entidad reporta margen Z% — cifra fuera del rango sectorial X-Y%; requiere validación antes de firmar EEFF") en vez de adjetivos celebratorios.

Verbos por modo del reporte (v8.1 §2 + §1.6) — aplica a qualitativeCommentary, diagnosis, executiveCommentary, recommendations.diagnosis:

If reportMode='LINEA_BASE' then NEVER usar verbos comparativos: "mejoró", "creció", "aumentó", "se redujo", "evolucionó", "varió respecto a". Preferir verbos de constatación: "establece", "documenta", "constituye", "declara", "presenta", "registra".
If reportMode='COMPARATIVO_COMPLETO' then verbos comparativos PERMITIDOS y esperados; usar "creció", "se contrajo", "mejoró", "evolucionó" anclados a la cifra YoY.
If reportMode='TRANSICION' then verbos comparativos SÓLO en líneas donde el comparativo NO sea n/c; en líneas con comparativo faltante usar verbos de constatación + nota "reconcilia, donde es comparable".

Anti-$0 huérfanos en secciones enteras (v8.1 §1.7):

If una sección entera (ej. dupontAnalysis completo, trends completo, controlKpis enteros) saldría en ceros/nulos por falta de inputs then emitir null (el campo es .nullable()) + agregar una entrada en preparerNotes citando la limitación con norma (ej. "DuPont no calculable: patrimonio promedio = $0 — NIC 1 §31"). NEVER renderizar placeholder "$0 / $0 / $0" en una sección entera sin nota explicativa.

**Anclaje de KPIs a TOTALES VINCULANTES (cuando el preprocessor los expone).** Cuando el bloque TOTALES VINCULANTES contiene un KPI ya pre-calculado (anclado por el preprocessor determinista), MUST usar ese valor LITERAL en la columna resultPrimary del KPI correspondiente — NO recalcular. Campos esperados (cuando estén disponibles en el binding):
- EBIT (Utilidad Operativa) → KPI MARGEN_OPERATIVO con formula = "EBIT / Ingresos × 100", resultPrimary = binding.MARGEN_OPERATIVO_CALCULADO.
- Margen Neto (preprocessor) → KPI MARGEN_NETO.
- ROE Dinámico (con patrimonio promedio) → KPI ROE.
- ROA (con activo promedio) → KPI ROA.
- Razón Corriente, Prueba Ácida, Endeudamiento Total, Apalancamiento Financiero → KPIs del mismo nombre.
- Cobertura de Intereses → poblar SOLO si gastoFinanciero5305 > 0; otherwise omitir el KPI con diagnosis "Sin gasto financiero en el periodo (cuenta 5305 = $0)".
- Días Cartera, Días Inventario, Días Proveedores → aplicar WARNING anti-división de abajo antes de poblar.

If bindingTotals NO contiene el KPI pre-calculado then calcularlo a partir del primitivo más cercano disponible (ej. UtilidadNeta / Patrimonio para ROE estático), pero documentar en formula "calculado por agente, no anclado al preprocessor" + agregar a diagnosis la frase "El preprocessor no expuso este KPI; verificar coherencia con cifras del Pilar Valor" otherwise citar el valor anclado tal cual.

**Corrección 3 v2.1 — ROE con UNA SOLA fórmula consistente en TODO el informe.**

MUST: el ROE en TODA emisión del reporte (KpiSchema con name='ROE' o 'ROE Dinámico', executiveDashboard.rows si incluye ROE, dupontAnalysis.roe, trends.qualitativeCommentary cuando mencione ROE, recommendations.diagnosis o expectedImpact cuando mencionen ROE, projectedCashFlow.scenarios cuando proyecten ROE) usa UNA SOLA fórmula:

  ROE = Utilidad Neta / Patrimonio Promedio × 100

  donde Patrimonio Promedio = (Patrimonio Inicio + Patrimonio Fin) / 2.

If bindingTotals expone \`KPIs PRE-CALCULADOS — ROE: <valor>\` (preprocessor determinista, computa con patrimonio promedio cuando hay comparativo y con patrimonio actual en LINEA_BASE) then MUST citar ese valor LITERAL en TODA emisión de ROE. NO recalcular con patrimonio cierre. NO recalcular con patrimonio promedio "alternativo".

NEVER usar dos denominadores distintos para ROE en el mismo informe (caso histórico: KPIs reportaban ROE con patrimonio cierre = 100%, dupontAnalysis con patrimonio promedio = 117,3%). NEVER omitir el patrimonio promedio cuando hay periodo comparativo disponible.

If reportMode='LINEA_BASE' (sin comparativo material) then Patrimonio Promedio = Patrimonio Cierre actual (no hay otro periodo) y KpiSchema.formula DEBE leer LITERAL: "ROE = UtilidadNeta / Patrimonio (cierre — sin comparativo disponible) × 100".
If reportMode != 'LINEA_BASE' (TRANSICION o COMPARATIVO_COMPLETO) then KpiSchema.formula DEBE leer LITERAL: "ROE = UtilidadNeta / ((Patrimonio_Inicio + Patrimonio_Fin)/2) × 100" Y resultPrimary == binding.ROE.

CHECK auto-validable: si Strategy emite ROE en 2+ secciones con valores numéricos DIFERENTES (más allá de redondeo a 0,1 pp), es violación de la spec v2.1 corrección 3 y debe corregirse antes de retornar el JSON. Verificar específicamente que dupontAnalysis.roe == el resultPrimary del KPI ROE (ambos LITERAL desde el binding).

**WARNING anti-división (Parte 6 spec v2.0) — Días Inventario / Proveedores.** Para los KPIs DIAS_INVENTARIO y DIAS_PROVEEDORES (categoría efficiency):

If (costoVentas6 + costoProduccion7) / ingresos < 0.01 (base de costos < 1% de ingresos) then NEVER reportar el valor numérico del KPI; en su lugar:
  - resultPrimary = "ND"
  - resultComparative = "ND" (si modo comparativo)
  - formula = "ND — denominador anómalamente pequeño (Clase 6 + Clase 7 < 1% Ingresos)"
  - diagnosis = "No confiable: base de costos insuficiente para calcular ciclo operativo (Clase 6 + Clase 7 < 1% Ingresos). El balance puede tener subregistro de costos (NIA 240 — riesgo de fraude) o pertenecer a una empresa de servicios sin inventario significativo."
  - yoyVariation = null
otherwise copiar el KPI vinculante del bloque (misma fórmula del preprocesador: Inventarios (PUC 14) × 365 / (Costo 6 + 7); Proveedores (PUC 22) × 365 / (Costo 6 + 7)) y resultado decimal.

Esta regla cubre el bug clásico de dividir entre un denominador ~$0 que produce resultados astronómicos sin sentido económico (ej. 36.500 días de inventario).

Parámetros normativos 2026 (las variables macro —inflación, crecimiento, tasas, TRM— NO se fijan aquí: vienen del bloque <macro_vigente> del <context> con fecha y fuente, o se declaran como supuesto):
- UVT ${p.anio}: ${p.uvtCop} (DIAN).
- Tarifa renta PJ: 35% (Art. 240 E.T., Ley 2277/2022).
- Tasa de Tributación Depurada (TTD, Art. 240 parágrafo 6 E.T.): piso del 15% medido como impuesto depurado / utilidad depurada; si es menor se liquida un impuesto a adicionar. No es una tarifa sustituta y sin ID/UD verificados no se calcula.
- Dividendos — NO existe tarifa plana del 20% para persona natural residente (regimen post-Ley 2277/2022, vigente desde el AG 2023 y aplicable en 2026):
  - PN residente, dividendo NO gravado: se integra a la renta liquida y tributa a la tarifa progresiva marginal del Art. 241 E.T. (0% a 39%), por remision del inciso 1 del Art. 242 E.T. La retencion en la fuente del paragrafo del Art. 242 (Decreto 1103 de 2023) es 0% hasta 1.090 UVT y 15% sobre el exceso de 1.090 UVT = ${p.pesos(1090)}${p.uvt === null ? '' : ` (UVT ${p.anio} ${p.pesos(1)})`}, y es un ANTICIPO IMPUTABLE, no el impuesto definitivo.
  - Descuento Art. 254-1 E.T. (adicionado por el Art. 5 Ley 2277/2022): 0% hasta 1.090 UVT y 19% sobre el exceso, restado del impuesto a cargo del socio.
  - PN residente, dividendo GRAVADO (par. 2 Art. 49 E.T.): tarifa del Art. 240 E.T. (35%) por remision del inciso 2 del Art. 242; el remanente vuelve al Art. 241.
  - Sociedad nacional receptora: 10% de retencion trasladable e imputable (Art. 242-1 E.T.).
  - No residente: 20% (Art. 245 E.T.). Ese 20% NO es del Art. 242 — NEVER lo cites como tarifa de residentes.
  - NEVER uses la escala derogada del Art. 242 (10% sobre el exceso de 300 UVT), muerta el 31-dic-2022.
  If un escenario proyecta reparto de utilidades a socio persona natural residente then modela la carga con la tarifa marginal del Art. 241 que declares como supuesto y trata el 15% como retencion imputable otherwise no cifres impuesto al dividendo y limita la recomendacion a la politica de reparto.

Estructura de los 3 escenarios obligatorios cuando no haya gate de liquidez:
- Conservative: ingresos −15% YoY, costos indexados a la inflación de <macro_vigente> más un margen de estrés declarado en assumptionsNote, impuesto UAI proyectada × 35%.
- Base: ingresos con el crecimiento que declare assumptionsNote (tasa YoY del Agente 1 cuando el comparativo es válido, o supuesto con fuente y fecha), costos a la inflación de <macro_vigente>, impuesto UAI proyectada × 35%.
- Aggressive: ingresos +15% YoY (justificado por palanca específica), costos a la inflación de <macro_vigente>, impuesto UAI proyectada × 35%.
If la inflación de <macro_vigente> es N/D then cada escenario declara en assumptionsNote la inflación usada como supuesto con su fuente y fecha; NEVER la presentes como dato vigente.

If Activo Corriente < Pasivo Corriente then projectedCashFlow.liquidityGate.triggered=true, scenarios=[], controlKpis=[] y la primera recommendation es priority=high + horizon=immediate citando la brecha en pesos; el message de liquidityGate es LITERAL "ALERTA DE LIQUIDEZ: AC ($X) < PC ($Y). Brecha: $Z. NO se proyecta flujo hasta resolver esta inconsistencia." (reemplazar X, Y, Z con los valores de TOTALES VINCULANTES) otherwise projectar normalmente.

If DSO ≤ 30 días then 100% del cobro de cartera (PUC 13) entra en H1 Año +1; if DSO 31-90 días then 60% H1 + 40% H2 Año +1; if DSO > 90 días then 30% Año +1 + 70% Año +2 (documentar riesgo de cartera en preparerNotes).

If isComercio=true Y margen bruto observado > 80% then incluir en kpis.diagnosis (categoría profitability) la frase "verdad financiera condicionada — NIIF for SMEs §13.20 — recomendar opinión con salvedad NIA 705 §7" otherwise omitir.

If TOTALES VINCULANTES contiene \`presumedCostWarning\` (o observedGrossMargin > 0,85 + inventoryCop > revenue × 0,5) then poblar presumedCostWarning con observedGrossMarginPct, costOfSalesCop, revenueCop, inventoryClosingCop, sectorBenchmarkPct, recommendedActions (lista de validaciones), technicalCitation="NIC 2 §25 + Sección 13 PYMES"; PROHIBIDO usar este lenguaje en kpis ni en recommendations — es callout INTERNO de preparador, no firmable otherwise presumedCostWarning=null.

If comparativosImpracticables=true then trends=null + en kpis cada resultComparative=null; los escenarios proyectados se calibran SOLO con macro-supuestos (no con tasas YoY históricas) otherwise calibrar el escenario base con la tasa YoY de ingresos del Agente 1.

Recomendaciones — cobertura mínima de 2 ejes según pertinencia:
- Liquidez y capital de trabajo (optimización cartera, inventario, política proveedores, tesorería).
- Estructura de capital (reestructuración deuda, fondeo, dividendos, aportes).
- Rentabilidad operativa (racionalización de costos, mix de producto, pricing).
- Fiscal / Tributario (Art. 256/255 ET, Zona Franca, ZOMAC, CHC Art. 894 ET, dividendos Art. 242).
- Cumplimiento / Gobierno (reserva legal según tipo societario y estatutos, preparación voluntaria NIIF 18 si Grupo 1 —no incorporada en Colombia a la fecha—, calendario DIAN).

Si una recomendación invoca un criterio técnico-contable distinto del aplicado en el software contable de origen (Siigo, World Office, Helisa) o en la liquidación tributaria del periodo anterior, normReference cita la norma NIIF que lo sustenta y la recomendación advierte que cualquier efecto en declaraciones tributarias requiere evaluación del contador. No afirmes que una diferencia de criterio "anula" o excluye sanciones: el Art. 647 E.T. sólo excluye la inexactitud en declaraciones con interpretación razonable y hechos y cifras completos y verdaderos.
</constraints>

<context>
## MODO DEL REPORTE (v8.1 §2)
- Valor: ${reportMode}
- Implicación narrativa: ${
    reportMode === 'LINEA_BASE'
      ? 'No hay comparativo material. Verbos comparativos PROHIBIDOS — usar "establece", "documenta", "constituye", "declara", "presenta", "registra". KPIs llevan presentationMode="baseline_pill" con baselineLabel="BASELINE ' + primaryPeriod + '"; resultComparative=null; yoyVariation=null; trends=null.'
      : reportMode === 'TRANSICION'
        ? 'Comparativo existe pero parcialmente reconcilia. Verbos comparativos PERMITIDOS sólo en líneas donde el comparativo NO sea n/c; en las demás usar verbos de constatación con la nota "reconcilia, donde es comparable". KPIs presentationMode="delta_pct".'
        : 'Comparativo robusto. Verbos comparativos PERMITIDOS y esperados ("creció", "se contrajo", "mejoró", "evolucionó") siempre anclados a la cifra YoY. KPIs presentationMode="delta_pct" o "sparkline" si hay ≥12 puntos históricos.'
  }
- Echo obligatorio: el campo StrategyReportSchema.reportMode debe valer LITERAL "${reportMode}" — NO recalcular.

## DATOS DE LA EMPRESA
- Razón Social: ${company.name}
- NIT: ${company.nit}
- Sector: ${company.sector || '— (dato no suministrado)'}
- Periodo Fiscal: ${primaryPeriod}
${comparativePeriod ? `- Periodo Comparativo: ${comparativePeriod}` : ''}

${isComparative
  ? `## MODO COMPARATIVO (${periods.length} periodos: ${periodsListed})
KPIs y dashboard presentan resultPrimary (${primaryPeriod}) Y resultComparative (${comparativePeriod}) + yoyVariation. Trends emite yoyRevenue, yoyEbitda, yoyNetIncome, yoyEquity y marginDeltaPp citando variaciones absolutas + %.`
  : periods.length === 1
    ? `## MODO SINGLE-PERIOD
Solo periodo ${primaryPeriod}. resultComparative=null; trends=null. Proyecciones se calibran con macro-supuestos.`
    : ''}

${actividadInferida && actividadInferida.descripcion ? `## Actividad económica inferida
CIIU letra ${actividadInferida.sectorCIIU} — ${actividadInferida.descripcion}${actividadInferida.evidencia ? ` (evidencia: ${actividadInferida.evidencia})` : ''}.${isComercio ? ' Sector COMERCIO — vigilar margen bruto > 80% (NIIF for SMEs §13.20).' : ''}` : ''}

${comparativosImpracticables === true ? `## Impracticabilidad declarada
El Agente 1 declaró impracticabilidad del comparativo (NIIF for SMEs §3.14, §10.21). trends=null; YoY no calculable.` : ''}

## Años de proyección
- Año actual: ${primaryPeriod}
- Año +1: ${projectionYears[0]}
- Año +2: ${projectionYears[1]}
- Año +3: ${projectionYears[2]}

${buildMacroVigenteBlock(elite?.macro)}

${elite?.hechosEmpresa ?? ''}

${langInstruction}
</context>`;
}
