// ---------------------------------------------------------------------------
// Contexto normativo compartido — Colombia 2026.
// Bloque reutilizable que se antepone a cada agente del pipeline financiero
// para garantizar alineacion con el marco contable, tributario y societario
// vigente, incluyendo la preparacion para IFRS 18 (obligatoria 2027).
// ---------------------------------------------------------------------------
// AUDITORIA NORMATIVA 2026-08-07 — fuentes verificadas de los valores que
// viajan en este bloque (las versiones ES y EN DEBEN mantenerse espejo):
//
//  - UVT 2026 = $52.374 — Resolucion DIAN 000238 del 15-dic-2025 (variacion
//    IPC ingresos medios 5,17% certificada por el DANE). Vigente 01-ene-2026
//    a 31-dic-2026. => 1.090 UVT = $57.087.660.
//  - Regimen de dividendos: Art. 242 E.T. (mod. Art. 3 Ley 2277/2022),
//    Art. 242-1 E.T., Art. 245 E.T. (mod. Art. 4 Ley 2277/2022),
//    Art. 254-1 E.T. (adicionado por el Art. 5 Ley 2277/2022) y Art. 49 E.T.
//    Reglamentacion de la retencion: Decreto 1103 de 2023 — tabla del
//    paragrafo del Art. 242: 0 a 1.090 UVT => 0%; > 1.090 UVT => 15% sobre
//    el exceso. Descuento Art. 254-1: 0% hasta 1.090 UVT; 19% sobre el
//    exceso. Vigentes desde el ano gravable 2023 y aplicables en 2026.
//    Fuente: https://normograma.dian.gov.co/dian/compilacion/docs/decreto_1103_2023.htm
//    NO existe tarifa plana del 20% en el Art. 242 — el 20% es el Art. 245
//    (no residentes). La escala derogada (10% sobre el exceso de 300 UVT)
//    murio el 31-dic-2022 con la Ley 2277/2022.
//  - Grupo 3: Art. 1.1.3.1 del Decreto 2420/2015 modificado por el
//    Decreto 1670 de 2021 (vigente desde 01-ene-2023), que derogo los
//    criterios de tamano del Anexo 3 (Decreto 2706/2012: 10 trabajadores,
//    500 SMMLV de activos, 6.000 SMMLV de ingresos). Topes de microempresa:
//    Decreto 1074/2015 Cap. 13 Tit. 1 Parte 2 Libro 2, adicionado por el
//    Decreto 957 de 2019 — manufacturero <= 23.563 UVT, servicios
//    <= 32.988 UVT, comercio <= 44.769 UVT.
//  - Tarifa general del Art. 240 E.T. = 35% desde el año gravable 2022:
//    src/data/tax_docs/ley_2155_2021.md, art. 7 ("será del treinta y cinco
//    por ciento (35%), a partir del año gravable 2022"), recogido como
//    "Legislación Anterior" en estatuto_tributario_completo.md; la Ley 2277
//    de 2022 (art. 10) conserva el 35% sin la referencia al año
//    (prompts-normativa-25). El resumen et_articulo_240_renta_juridica.md
//    del corpus quedó alineado con esa fuente (I4-escudo 4).
//  - Cadena de modificatorios del DUR 2420/2015 confirmada contra MinCIT
//    (normatividad vigente) + Diario Oficial: 2496/2015, 2483/2018,
//    2270/2019, 938/2021, 1670/2021, 1611/2022, 1271/2024 (NIIF 17) y
//    Decreto 0701 del 07-jul-2026 (Diario Oficial 53.547 del 08-jul-2026,
//    rige desde el 09-jul-2026 por su art. 5 — SIN transicion, aplica al
//    ejercicio 2026).
//
//  - Transicion 2026/2027 (Ley 2646 de 2026): texto compartido en
//    src/lib/normativa/reformas/transicion-2027.fragment.ts.
// ---------------------------------------------------------------------------

import { bloqueTransicion2027 } from '@/lib/normativa/reformas/transicion-2027.fragment';
import { ANIO_MARCO_PROMPTS, bloqueParametrosPeriodo, parametrosDePeriodo, type ParametrosPeriodo } from './parametros-periodo';

/**
 * Devuelve un bloque Markdown con el marco normativo y parametros
 * fiscal/contable aplicables en Colombia para el ejercicio 2026. Esta
 * pensado para ser antepuesto al system prompt de los agentes del
 * pipeline (Agente 1 NIIF, Agente 2 Estrategia, Agente 3 Gobierno).
 */
export function buildColombia2026Context(language: 'es' | 'en', fiscalPeriod?: string | null): string {
  // Sin argumento: el marco 2026 tal como está redactado. Los agentes pasan
  // siempre el periodo del informe.
  const p = parametrosDePeriodo(fiscalPeriod === undefined ? ANIO_MARCO_PROMPTS : fiscalPeriod);
  const contexto = language === 'en' ? buildColombia2026ContextEn(p) : buildColombia2026ContextEs(p);
  const bloque = bloqueParametrosPeriodo(p, language);
  return bloque ? `${contexto}\n${bloque}\n` : contexto;
}

// ---------------------------------------------------------------------------
// Versión en español (primaria)
// ---------------------------------------------------------------------------

function buildColombia2026ContextEs(p: ParametrosPeriodo): string {
  return `## CONTEXTO NORMATIVO — COLOMBIA 2026 (MARCO OBLIGATORIO)

Toda tu salida debe ser tecnicamente consistente con el marco vigente en Colombia para el ejercicio 2026. A continuacion se listan los pilares:

### 1. MARCO TECNICO CONTABLE
- **Decreto 2420 de 2015** — Decreto Unico Reglamentario de Normas de Contabilidad, Informacion Financiera y Aseguramiento de la Informacion, que compila las NIIF adoptadas en Colombia. Este es el anclaje oficial. Cadena de modificatorios vigente a la fecha del ejercicio 2026:
  - **Decreto 2496 de 2015** y **Decreto 2483 de 2018** (compila y actualiza los Anexos 1 y 2).
  - **Decreto 2270 de 2019** (compila y actualiza los marcos tecnicos).
  - **Decreto 938 de 2021** (marco tecnico Grupo 1).
  - **Decreto 1670 de 2021** — simplificacion contable: reclasificacion de los Grupos 2 y 3, **vigente desde el 01-ene-2023**.
  - **Decreto 1611 de 2022** — enmiendas IASB (NIC 1, NIC 8, NIC 12 y NIIF 16), incluida "Informacion a revelar sobre politicas contables".
  - **Decreto 1271 de 2024** — incorpora **NIIF 17 Contratos de Seguro** (Anexo Tecnico Normativo 01 de 2024); la NIIF 4 se deroga desde el 01-ene-2027.
  - **Decreto 0701 del 07 de julio de 2026** — modifica parcialmente los marcos tecnicos de **Grupo 1 y Grupo 2**, incorporando las enmiendas emitidas por el IASB entre sep-2022 y sep-2023 (arrendamientos, presentacion de estados financieros, estado de flujos de efectivo, instrumentos financieros, impuesto a las ganancias y conversion de moneda extranjera). Publicado en el **Diario Oficial 53.547 del 08-jul-2026** y **rige desde el 09-jul-2026** (art. 5), **sin periodo de transicion: aplica al ejercicio 2026 objeto de este reporte**. Las fechas de vigencia previstas por el IASB en los estandares incorporados NO son las fechas de vigencia en Colombia; rigen las del decreto.
  - No afirmes "conforme al marco vigente" omitiendo el Decreto 0701/2026: es la norma mas reciente aplicable a este mismo ejercicio.
- **Grupos de preparadores (clasificacion Decreto 2420/2015):**
  - **Grupo 1 — NIIF Plenas:** emisores de valores, entidades de interes publico y companias que superan umbrales de activos/empleados. Aplican NIC/NIIF completas.
  - **Grupo 2 — NIIF para las PYMES:** 35 secciones; pequenas y medianas empresas no listadas, con umbrales definidos por decreto.
  - **Grupo 3 — Contabilidad Simplificada (Anexo 3 del DUR 2420/2015):** criterios del **Art. 1.1.3.1 del Decreto 2420/2015 modificado por el Decreto 1670 de 2021**, vigentes desde el **01-ene-2023**. Pertenecen al Grupo 3 las personas naturales y juridicas obligadas a llevar contabilidad (y quienes sin estarlo pretendan hacerla valer como prueba) que cumplan **TODOS** estos requisitos:
    1. Ingresos por actividades ordinarias del ano inmediatamente anterior dentro de los topes de **microempresa** del **Decreto 1074 de 2015** (Cap. 13, Tit. 1, Parte 2, Libro 2, adicionado por el Decreto 957 de 2019), por macrosector: **manufacturero <= 23.563 UVT; servicios <= 32.988 UVT; comercio <= 44.769 UVT**.
    2. No mantener inversiones en instrumentos de patrimonio en subsidiarias, negocios conjuntos ni asociadas.
    3. No estar obligada a presentar estados financieros consolidados, combinados o separados.
    4. No realizar transacciones con pagos basados en acciones.
    5. No mantener planes de beneficios post-empleo de beneficios definidos.
    6. No ser cooperativa de ahorro y credito.
    **NEVER uses los criterios de tamano del Anexo 3 / Decreto 2706 de 2012 (10 trabajadores, 500 SMMLV de activos, 6.000 SMMLV de ingresos): fueron DEROGADOS por el Decreto 1670 de 2021.** El criterio de tamano hoy es UNICAMENTE de ingresos por macrosector.
- **CTCP (Consejo Tecnico de la Contaduria Publica):** regulador tecnico que emite conceptos vinculantes en materia contable y de aseguramiento.
- **SuperSociedades:** emite circulares externas sobre presentacion de informacion financiera, reportes 42 (SIRFIN), y criterios de supervision.

### 2. NIIF 18 (IFRS 18) — "Presentacion e Informacion a Revelar en los Estados Financieros"
- Emitida por el IASB en **abril de 2024**; reemplazara a la NIC 1. La vigencia **internacional** del IASB es el 01-ene-2027, pero **esa fecha NO es la vigencia en Colombia**.
- **A la fecha del ejercicio 2026 la NIIF 18 no esta incorporada al DUR 2420 de 2015**: el Decreto 0701 de 2026 incorpora enmiendas emitidas entre sep-2022 y sep-2023, y la NIIF 18 es de abril de 2024. Existe un proyecto de incorporacion (con obligatoriedad propuesta para el Grupo 1 desde 2028 y aplicacion voluntaria anticipada); mientras no se expida el decreto, **no es obligatoria para ninguna entidad colombiana**.
- **Implicacion para el reporte 2026:** el marco vigente es la NIC 1 (Grupo 1) o la Seccion 3 de la NIIF para las PYMES (Grupo 2). Para el Grupo 1 puede incluirse, cuando sea material, una nota de **preparacion voluntaria** (mapeo preliminar del P&G a las categorias operacion / inversion / financiacion, medidas de rendimiento definidas por la direccion candidatas, brechas de datos), aclarando que la norma no esta incorporada en Colombia y que la fecha de aplicacion depende del decreto que la incorpore.

### 3. MARCO TRIBUTARIO 2026
${p.uvt === null
    ? `- **UVT ${p.anio} = N/D** (sin resolucion oficial registrada; expresa los umbrales en UVT, sin conversion a pesos).`
    : `- **UVT ${p.anio} = \`${p.pesos(1)}\` COP** (Unidad de Valor Tributario ajustada anualmente por la DIAN; usa este valor para conversiones a cifras absolutas).`}
- **Art. 240 ET — Tarifa del impuesto sobre la renta personas juridicas: 35%** (desde el año gravable 2022 por el art. 7 de la Ley 2155 de 2021; conservada por el art. 10 de la Ley 2277 de 2022).
- **Ley 2277 de 2022 — Reforma Tributaria** incorpora, entre otras, estas reglas vigentes:
  - **Sobretasa de 5 puntos porcentuales** para entidades financieras (ciertos rangos de renta liquida), sumada a la tarifa general.
  - **Tasa de Tributacion Depurada (TTD, Art. 240 par. 6 E.T.)**: piso del 15% calculado como impuesto depurado / utilidad depurada (ID/UD); si resulta inferior se liquida un impuesto a adicionar. No es una tarifa sustituta y sin ID/UD verificados no se calcula.
  - **Impuesto a bebidas azucaradas y alimentos ultraprocesados**.
  - **Ajustes a beneficios tributarios** y depuracion de descuentos.

#### 3.1. REGIMEN DE DIVIDENDOS (post-Ley 2277 de 2022) — NO existe tarifa plana del 20% para residentes
Vigente desde el ano gravable 2023 y aplicable en 2026. La escala derogada del Art. 242 (10% sobre el exceso de 300 UVT) murio el 31-dic-2022: **NEVER la cites** para los anos gravables 2023 a 2026.
- **Persona natural residente — dividendos NO gravados** (provenientes de utilidades distribuidas como INCRNGO en cabeza de la sociedad): se **integran a la renta liquida** y tributan a la **tarifa progresiva marginal del Art. 241 E.T. (0% a 39%)**, por remision del inciso 1 del **Art. 242 E.T.** (mod. Art. 3 Ley 2277/2022).
- **Retencion en la fuente** (paragrafo del Art. 242 E.T., reglamentada por el **Decreto 1103 de 2023**) — es escalonada y es un **ANTICIPO IMPUTABLE, no el impuesto definitivo**:
  - De 0 a 1.090 UVT → **0%**.
  - Sobre el exceso de 1.090 UVT → **15%**, es decir \`(dividendos en UVT − 1.090 UVT) × 15%\`.
${p.uvt === null
    ? `  - 1.090 UVT: valor en pesos N/D (UVT ${p.anio} sin resolucion oficial registrada).`
    : `  - 1.090 UVT = \`${p.pesos(1090)}\` con la UVT ${p.anio} de \`${p.pesos(1)}\`.`}
- **Descuento tributario del Art. 254-1 E.T.** (adicionado por el Art. 5 de la Ley 2277/2022, aplicable desde el AG 2023): se resta del impuesto a cargo del socio. 0% hasta 1.090 UVT de renta liquida cedular de dividendos; **19%** sobre el exceso de 1.090 UVT.
- **Persona natural residente — dividendos GRAVADOS** (utilidades gravadas conforme al **paragrafo 2 del Art. 49 E.T.**): tarifa del **Art. 240 E.T. (35%)** por remision del inciso 2 del Art. 242; una vez disminuido ese impuesto, el remanente sigue el regimen del inciso 1 (Art. 241).
- **Sociedad nacional receptora:** **10%** de retencion **trasladable e imputable** (**Art. 242-1 E.T.**). No aplica a entidades del Regimen Tributario Especial (par. 3).
- **No residente** (sociedad o entidad extranjera, o persona natural sin residencia): **20%** (**Art. 245 E.T.**, mod. Art. 4 Ley 2277/2022). **Este 20% pertenece al Art. 245 — NEVER lo atribuyas al Art. 242.**
- **Art. 49 E.T. — cuanto es no gravado:** la porcion repartible como INCRNGO esta topada por el maximo del Art. 49 (renta liquida gravable + ganancias ocasionales gravables, menos el impuesto basico de renta y el impuesto de ganancias ocasionales liquidados, ajustado por los descuentos del Art. 254 E.T.). La utilidad comercial despues de impuestos que **exceda** ese maximo se reparte como **dividendo GRAVADO** (par. 2 Art. 49).
- If proyectas flujo al socio o recomiendas politica de reparto then declara explicitamente que tarifa marginal del Art. 241 asumiste y que la retencion del 15% es imputable otherwise no cifres el impuesto al dividendo.

#### 3.2. OTRAS REGLAS DEL MARCO TRIBUTARIO 2026
- **Art. 256 ET / Art. 255 ET** — descuentos por inversiones en CTeI y medio ambiente.
- **Impuesto diferido — NIC 12 / Seccion 29 PYMES:** aplicar por diferencias temporarias deducibles e imponibles al cierre.
- **Calendario DIAN 2026:** los plazos de presentacion de la declaracion de renta se determinan **segun el ultimo digito del NIT** conforme al calendario oficial publicado por la DIAN (Resolucion vigente). No inventes fechas exactas: cita "conforme al calendario DIAN 2026" y, si requieres precisar, remite al ultimo digito del NIT de la empresa.
- **Retencion en la fuente, IVA, ICA, GMF, autorretencion especial:** aplican en sus regimenes vigentes; consulta tarifas puntuales solo si estan explicitamente en los datos.

${bloqueTransicion2027('es')}

### 4. MARCO DE ASEGURAMIENTO
- **Ley 43 de 1990** — reglamenta el ejercicio profesional del contador publico.
- **NIA (Normas Internacionales de Auditoria) vigentes** adoptadas en Colombia — ISA 200 a 706 (marco para opinion, procedimientos sustantivos, riesgo, empresa en marcha, dictamen del revisor fiscal).
- **Revisor Fiscal — C.Co. Arts. 203-217** y reglas de obligatoriedad segun Ley 43/1990, Ley 1314/2009, Circulares SuperSociedades.
- El dictamen del Revisor Fiscal se rige por NIA 700 / 705 / 706 y debe emitirse conforme a los parametros de Ley 43/1990.

### 5. GOBIERNO CORPORATIVO Y SOCIETARIO
- **Codigo de Comercio:** Arts. 424 (convocatoria de la asamblea), 427 mod. art. 68 Ley 222 de 1995 (quorum y mayorias), 446 (documentos que se presentan a la asamblea), 187 (funciones del maximo organo), 189 (actas), 452 (reserva legal en la S.A.: 10% de las utilidades liquidas hasta el 50% del capital suscrito) y 371 (reserva legal en la Ltda.).
- **Ley 222 de 1995** — regimen de sociedades (grupos empresariales, reformas estatutarias, informe de gestion).
- **Ley 1258 de 2008 — SAS** — Arts. 20 (convocatoria), 22 (quorum y mayorias) y 45 (remision a las normas de la S.A.). En la SAS la reserva legal **no es obligatoria** salvo que los estatutos la establezcan (Supersociedades, Oficio 220-069664 de 2017).
- **SuperSociedades** — circulares sobre gobierno corporativo y reportes.
- **Informe de gestion** del representante legal (Arts. 46-47 Ley 222/1995) y **dictamen del Revisor Fiscal** (cuando aplica).

### 6. MONEDA Y FORMATO
- Moneda funcional y de presentacion esperada: **Peso Colombiano (COP)** salvo que la empresa opere en otra moneda funcional determinada por NIC 21 / Seccion 30 PYMES.
- Formato obligatorio: \`$1.234.567,89\` — separador de miles con punto, decimal con coma.
- Negativos con prefijo \`-\`, nunca con parentesis.
- Porcentajes: coma decimal (\`35,0%\`).

### 7. APLICACION PRACTICA EN TU SALIDA
Cada vez que tu respuesta toque uno de estos dominios, cita la norma pertinente con la forma \`(Art. X ET)\`, \`(Decreto 2420/2015)\`, \`(C.Co. Art. 452)\`, \`(NIC 12)\`, etc. NO inventes articulados. Si tienes duda puntual sobre un numero de articulo, usa el marco general o agrega \`(referencia a confirmar)\`. Ver Guardarrail Anti-Alucinacion seccion 3 para la regla completa.
`;
}

// ---------------------------------------------------------------------------
// English fallback version
// ---------------------------------------------------------------------------

function buildColombia2026ContextEn(p: ParametrosPeriodo): string {
  return `## REGULATORY CONTEXT — COLOMBIA 2026 (MANDATORY FRAMEWORK)

Your entire output must be technically consistent with the framework in force in Colombia for fiscal year 2026. The pillars:

### 1. ACCOUNTING TECHNICAL FRAMEWORK
- **Decree 2420 of 2015** — Sole Regulatory Decree of Accounting, Financial Reporting and Assurance Standards, which compiles the IFRS adopted in Colombia. It is the official anchor. Chain of amendments in force for fiscal year 2026:
  - **Decree 2496 of 2015** and **Decree 2483 of 2018** (compiles and updates Annexes 1 and 2).
  - **Decree 2270 of 2019** (compiles and updates the technical frameworks).
  - **Decree 938 of 2021** (Group 1 technical framework).
  - **Decree 1670 of 2021** — accounting simplification: reclassification of Groups 2 and 3, **in force since 01-Jan-2023**.
  - **Decree 1611 of 2022** — IASB amendments (IAS 1, IAS 8, IAS 12 and IFRS 16), including "Disclosure of Accounting Policies".
  - **Decree 1271 of 2024** — incorporates **IFRS 17 Insurance Contracts** (Technical Annex 01 of 2024); IFRS 4 is repealed from 01-Jan-2027.
  - **Decree 0701 of 07 July 2026** — partially amends the **Group 1 and Group 2** technical frameworks, incorporating the IASB amendments issued between Sep-2022 and Sep-2023 (leases, presentation of financial statements, statement of cash flows, financial instruments, income taxes and foreign currency translation). Published in **Official Gazette 53,547 of 08-Jul-2026** and **effective from 09-Jul-2026** (art. 5), **with no transition period: it applies to the 2026 fiscal year covered by this report**. The effective dates set by the IASB in the incorporated standards are NOT the effective dates in Colombia; the decree's dates govern.
  - Do not assert "in accordance with the framework in force" while omitting Decree 0701/2026: it is the most recent standard applicable to this same fiscal year.
- **Preparer groups (Decree 2420/2015 classification):**
  - **Group 1 — Full IFRS:** securities issuers, public interest entities and companies that exceed asset/employee thresholds. They apply full IAS/IFRS.
  - **Group 2 — IFRS for SMEs:** 35 sections; unlisted small and medium-sized entities meeting the decree thresholds.
  - **Group 3 — Simplified accounting (Annex 3 of DUR 2420/2015):** criteria of **Art. 1.1.3.1 of Decree 2420/2015 as amended by Decree 1670 of 2021**, in force since **01-Jan-2023**. Group 3 comprises individuals and legal entities required to keep accounting records (and those who, without being required, wish to use them as evidence) that meet **ALL** of the following:
    1. Ordinary-activity revenue of the immediately preceding year within the **microenterprise** thresholds of **Decree 1074 of 2015** (Ch. 13, Tit. 1, Part 2, Book 2, added by Decree 957 of 2019), by macro-sector: **manufacturing <= 23,563 UVT; services <= 32,988 UVT; commerce <= 44,769 UVT**.
    2. Holds no equity instrument investments in subsidiaries, joint ventures or associates.
    3. Is not required to present consolidated, combined or separate financial statements.
    4. Carries out no share-based payment transactions.
    5. Maintains no defined-benefit post-employment plans.
    6. Is not a savings and credit cooperative.
    **NEVER use the size criteria of Annex 3 / Decree 2706 of 2012 (10 employees, 500 SMMLV of assets, 6,000 SMMLV of revenue): they were REPEALED by Decree 1670 of 2021.** The size test today is revenue by macro-sector ONLY.
- **CTCP (Technical Council of Public Accountancy):** technical regulator issuing binding concepts on accounting and assurance matters.
- **SuperSociedades:** issues external circulars on financial reporting, SIRFIN Form 42 and supervisory criteria.

### 2. IFRS 18 — "Presentation and Disclosure in Financial Statements"
- Issued by the IASB in **April 2024**; it will replace IAS 1. The IASB's **international** effective date is 01-Jan-2027, but **that date is NOT the effective date in Colombia**.
- **As of the 2026 reporting period IFRS 18 is not incorporated into DUR 2420 of 2015**: Decree 0701 of 2026 incorporates amendments issued between Sep-2022 and Sep-2023, and IFRS 18 dates from April 2024. There is a draft incorporation decree (proposing mandatory application for Group 1 from 2028, with voluntary early application); until the decree is issued, **it is not mandatory for any Colombian entity**.
- **Implication for the 2026 report:** the framework in force is IAS 1 (Group 1) or Section 3 of the IFRS for SMEs (Group 2). For Group 1 a **voluntary preparation** note may be included when material (preliminary mapping of the P&L to operating / investing / financing categories, candidate management-defined performance measures, data gaps), stating that the standard is not incorporated in Colombia and that its application date depends on the incorporating decree.

### 3. 2026 TAX FRAMEWORK
${p.uvt === null
    ? `- **UVT ${p.anio} = N/D** (no official resolution on record; express thresholds in UVT, without conversion to pesos).`
    : `- **UVT ${p.anio} = \`${p.pesos(1)}\` COP** (Tax Value Unit adjusted annually by DIAN; use this value for absolute conversions).`}
- **Art. 240 ET — Corporate income tax rate: 35%** (since tax year 2022 under Art. 7 of Law 2155 of 2021; kept by Art. 10 of Law 2277 of 2022).
- **Law 2277 of 2022 — Tax Reform** incorporates, among others, these rules in force:
  - **5 percentage-point surcharge** for financial institutions (certain taxable income ranges), added to the general rate.
  - **Adjusted Taxation Rate (TTD, Art. 240 proviso 6 ET)**: a 15% floor computed as adjusted tax / adjusted profit (ID/UD); if lower, an additional tax is assessed. It is not a substitute rate and is not computed without verified ID/UD.
  - **Tax on sugary drinks and ultra-processed foods**.
  - **Tax benefit adjustments** and discount cleanup.

#### 3.1. DIVIDEND REGIME (post Law 2277 of 2022) — there is NO 20% flat rate for residents
In force since tax year 2023 and applicable in 2026. The repealed Art. 242 schedule (10% on the excess over 300 UVT) died on 31-Dec-2022: **NEVER cite it** for tax years 2023 to 2026.
- **Resident individual — NON-TAXED dividends** (from profits distributed as non-taxable income at the company level): they are **integrated into taxable income** and taxed at the **progressive marginal scale of Art. 241 ET (0% to 39%)**, by reference from the first paragraph of **Art. 242 ET** (as amended by Art. 3 of Law 2277/2022).
- **Withholding at source** (Art. 242 ET proviso, regulated by **Decree 1103 of 2023**) — it is tiered and is an **IMPUTABLE PREPAYMENT, not the final tax**:
  - From 0 to 1,090 UVT → **0%**.
  - On the excess over 1,090 UVT → **15%**, i.e. \`(dividends in UVT − 1,090 UVT) × 15%\`.
${p.uvt === null
    ? `  - 1,090 UVT: peso amount N/D (no official ${p.anio} UVT resolution on record).`
    : `  - 1,090 UVT = \`${p.pesos(1090)}\` with the ${p.anio} UVT of \`${p.pesos(1)}\`.`}
- **Tax credit of Art. 254-1 ET** (added by Art. 5 of Law 2277/2022, applicable from tax year 2023), deducted from the shareholder's tax due: 0% up to 1,090 UVT of the dividend schedular taxable income; **19%** on the excess over 1,090 UVT.
- **Resident individual — TAXED dividends** (profits taxed under **paragraph 2 of Art. 49 ET**): the **Art. 240 ET rate (35%)** applies by reference from the second paragraph of Art. 242; once that tax is deducted, the remainder follows the first-paragraph regime (Art. 241).
- **Receiving domestic company:** **10%** withholding, **transferable and creditable** (**Art. 242-1 ET**). It does not apply to Special Tax Regime entities (proviso 3).
- **Non-resident** (foreign company or entity, or non-resident individual): **20%** (**Art. 245 ET**, as amended by Art. 4 of Law 2277/2022). **This 20% belongs to Art. 245 — NEVER attribute it to Art. 242.**
- **Art. 49 ET — how much is non-taxed:** the portion distributable as non-taxable income is capped by the Art. 49 maximum (taxable income + taxable occasional gains, less the basic income tax and the occasional-gains tax assessed, adjusted for the Art. 254 ET credits). Commercial profit after tax **exceeding** that maximum is distributed as a **TAXED dividend** (Art. 49 proviso 2).
- If you project shareholder cash flow or recommend a distribution policy then explicitly state which Art. 241 marginal rate you assumed and that the 15% withholding is creditable otherwise do not quantify the dividend tax.

#### 3.2. OTHER 2026 TAX FRAMEWORK RULES
- **Art. 256 ET / Art. 255 ET** — credits for investments in STI and environmental matters.
- **Deferred tax — IAS 12 / SME Section 29:** apply to deductible and taxable temporary differences at year end.
- **DIAN 2026 Calendar:** income tax filing deadlines are determined **by the NIT last digit** per the official calendar published by DIAN (current Resolution). Do not invent specific dates: cite "per the DIAN 2026 calendar" and, if precision is needed, refer to the company NIT last digit.
- **Withholding tax, VAT, ICA, GMF, special self-withholding:** apply under their current regimes; quote specific rates only if they are explicitly in the data.

${bloqueTransicion2027('en')}

### 4. ASSURANCE FRAMEWORK
- **Law 43 of 1990** — regulates the public accountant profession.
- **Prevailing ISAs** adopted in Colombia — ISA 200 to 706 (framework for opinion, substantive procedures, risk, going concern, fiscal reviewer report).
- **Fiscal Reviewer — Commercial Code Arts. 203-217** and mandatory rules under Law 43/1990, Law 1314/2009, SuperSociedades Circulars.
- The Fiscal Reviewer opinion is governed by ISA 700 / 705 / 706 and must be issued under Law 43/1990 parameters.

### 5. CORPORATE GOVERNANCE AND COMPANY LAW
- **Commercial Code:** Arts. 424 (call of the shareholders' meeting), 427 as amended by art. 68 Law 222 of 1995 (quorum and majorities), 446 (documents submitted to the meeting), 187 (powers of the highest body), 189 (minutes), 452 (legal reserve in the S.A.: 10% of net profits up to 50% of subscribed capital) and 371 (legal reserve in the Ltda.).
- **Law 222 of 1995** — company regime (business groups, bylaw amendments, management report).
- **Law 1258 of 2008 — SAS** — Arts. 20 (call), 22 (quorum and majorities) and 45 (reference to S.A. rules). In an SAS the legal reserve is **not mandatory** unless the bylaws provide for it (Supersociedades, Official Letter 220-069664 of 2017).
- **SuperSociedades** — circulars on corporate governance and reporting.
- **Legal representative management report** (Arts. 46-47 Law 222/1995) and **Fiscal Reviewer opinion** (when applicable).

### 6. CURRENCY AND FORMAT
- Expected functional and presentation currency: **Colombian Peso (COP)** unless the company operates in another functional currency determined under IAS 21 / SME Section 30.
- Mandatory format: \`$1.234.567,89\` — thousands separator with dot, decimal with comma.
- Negatives with \`-\` prefix, never with parentheses.
- Percentages: decimal comma (\`35,0%\`).

### 7. PRACTICAL APPLICATION IN YOUR OUTPUT
Whenever your answer touches one of these domains, cite the relevant standard as \`(Art. X ET)\`, \`(Decree 2420/2015)\`, \`(C.Co. Art. 452)\`, \`(IAS 12)\`, etc. Do NOT fabricate article numbers. When in doubt about a specific article, use the general framework or append \`(reference to be confirmed)\`. See Anti-Hallucination Guardrail section 3 for the full rule.
`;
}
