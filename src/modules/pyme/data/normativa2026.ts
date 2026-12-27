/**
 * Normativa laboral por periodo — Contabilidad Pyme.
 *
 * `normativaVigente(fecha)` entrega las cifras del periodo que se liquida. Toma
 * SMMLV, auxilio de transporte y UVT de `@/lib/normativa/parametros-anuales` y
 * DERIVA el resto (hora ordinaria, topes, aportes al mínimo, provisiones y
 * costo real). `NORMATIVA_2026` es el caso particular del cierre de 2026.
 *
 * Regla de la casa: ningún valor normativo se escribe sin su cita y su vigencia.
 * Cuando la norma es ESCALONADA (reforma laboral Ley 2466/2025, jornada
 * Ley 2101/2021) NO se colapsa en un solo número: se deja la tabla completa y
 * `calc.ts` resuelve la franja que corresponde a la fecha del hecho liquidado.
 *
 * La norma NUNCA es protagonista en pantalla: aquí vive el dato; en la UI se
 * muestra solo como nota pequeña gris al pie de cada concepto.
 *
 * Verificación normativa: 27 de diciembre de 2026.
 */
import { exigirParametro, parametroAnual, valorParaLiquidar } from '@/lib/normativa/parametros-anuales';
import {
  TOPE_AUXILIO_SMMLV,
  anioDe,
  aportesExonerables,
  fechaISO,
  reglaExoneracion114_1,
  type FechaLike,
} from '@/lib/payroll/normativa-laboral';

/* ─────────────────── Jornada máxima semanal — Ley 2101/2021 ─────────────────── */

/**
 * Gradualidad de la reducción de la jornada máxima legal (Ley 2101 de 2021,
 * art. 3 parágrafo — reducción escalonada sin disminución de salario).
 *
 * `divisorMes` = (horasSemana / 6) × 30 → es el divisor con el que se obtiene el
 * valor de la hora ordinaria a partir del salario MENSUAL (el sueldo remunera
 * los 30 días del mes, incluidos los de descanso, no solo las horas laboradas).
 * Es el divisor que usan las tablas publicadas de recargos 2026.
 *
 * Fuente: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=166506
 *         https://actualicese.com/horas-extra-y-recargos-2026-en-colombia/
 *         https://www.portafolio.co/economia/empleo/asi-queda-el-valor-de-la-hora-en-colombia-horas-extras-recargo-nocturno-y-dominical-a-partir-del-15-de-julio-498233
 */
export const JORNADA_GRADUALIDAD = [
  { desde: '2023-07-15', horasSemana: 47, divisorMes: 235 },
  { desde: '2024-07-15', horasSemana: 46, divisorMes: 230 },
  { desde: '2025-07-15', horasSemana: 44, divisorMes: 220 },
  { desde: '2026-07-15', horasSemana: 42, divisorMes: 210 }, // fin de la gradualidad
] as const;

/* ───────── Recargo dominical y festivo — Ley 2466/2025 (reforma laboral) ───────── */

/**
 * Art. 14 de la Ley 2466 de 2025 modificó el Art. 179 CST: el trabajo en día de
 * descanso obligatorio o festivo se remunera con recargo del 100 %, aplicable de
 * forma GRADUAL. El 75 % del texto original del Art. 179 dejó de regir el
 * 1-jul-2025.
 *
 * Liquidar un domingo con la franja equivocada genera salarios insolutos e
 * indemnización moratoria (Art. 65 CST), por eso la tabla se conserva completa:
 * una liquidación retroactiva DEBE usar la franja de la fecha en que se trabajó.
 *
 * Fuente: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=260676
 *         https://actualicese.com/liquidador-reforma-laboral-2025-valor-del-trabajo-en-dias-de-descanso-dominicales-y-festivos/
 */
export const RECARGO_DOMINICAL_GRADUALIDAD = [
  { desde: '1950-08-05', recargo: 0.75, norma: 'Art. 179 CST (texto original)' },
  { desde: '2025-07-01', recargo: 0.8, norma: 'Ley 2466/2025 art. 14 — gradualidad' },
  { desde: '2026-07-01', recargo: 0.9, norma: 'Ley 2466/2025 art. 14 — gradualidad' },
  { desde: '2027-07-01', recargo: 1.0, norma: 'Ley 2466/2025 art. 14 — plena aplicación' },
] as const;

/* ───────────── ARL — Decreto 1772/1994 art. 13 (compilado Dec. 1072/2015) ───────────── */

/**
 * Tabla de cotización de riesgos laborales. Tres valores por clase:
 *  - `inicial`: el que cotiza TODA empresa que ingresa al sistema y el que se
 *    mantiene mientras no haya reclasificación (es el valor por defecto).
 *  - `minimo` / `maximo`: extremos alcanzables solo tras variación del monto de
 *    cotización por siniestralidad (Decreto 1772/1994 arts. 12 y 13).
 *
 * OJO: el Decreto 1607/2002 es la tabla de CLASIFICACIÓN de actividades
 * económicas, no la de tarifas. La tarifa la fija el Decreto 1772/1994.
 *
 * Fuente: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=8803
 *         https://www.arlsura.com/index.php/decretos/130-decreto-1772-agosto-3-de-1994
 * Vigencia: sin modificación en 2026.
 */
export const ARL_TARIFAS = {
  I: { minimo: 0.00348, inicial: 0.00522, maximo: 0.00696 },
  II: { minimo: 0.00435, inicial: 0.01044, maximo: 0.01653 },
  III: { minimo: 0.00783, inicial: 0.02436, maximo: 0.04089 },
  IV: { minimo: 0.0174, inicial: 0.0435, maximo: 0.0696 },
  V: { minimo: 0.03219, inicial: 0.0696, maximo: 0.087 },
} as const;

/* ─────────── Exoneración de aportes — Art. 114-1 E.T. ─────────── */

/**
 * La exoneración del Art. 114-1 E.T. es CONJUNTA: cubre a la vez el aporte a
 * SALUD a cargo del empleador (8,5 %), SENA (2 %) e ICBF (3 %), por cada
 * trabajador que devengue individualmente MENOS de 10 SMMLV. No es posible
 * exonerar SENA/ICBF y seguir cobrando el 8,5 % de salud.
 *
 * NO están exonerados: pensión (12 %), ARL y caja de compensación (Ley 21/1982).
 *
 * Beneficiarios: sociedades y personas jurídicas contribuyentes declarantes de
 * renta, y personas naturales empleadoras con DOS O MÁS trabajadores. Quedan por
 * fuera, entre otros, la persona natural con un solo trabajador y las entidades
 * no contribuyentes de renta.
 *
 * Norma: Art. 114-1 E.T. (adicionado por la Ley 1819/2016, antecedente Ley
 * 1607/2012, ajustes Ley 2010/2019).
 * Fuente: https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_7163_2019.htm
 *         https://www.gerencie.com/exoneracion-de-aportes-a-seguridad-social-y-parafiscales.html
 * Vigencia: esta es la regla hasta el 31-dic-2026. Desde el 01-ene-2027 la Ley
 * 2646 de 2026 baja el umbral a 3 SMMLV y cobra una tarifa marginal sobre el
 * exceso: ver `reglaExoneracion114_1` en `@/lib/payroll/normativa-laboral`.
 */
export const EXONERACION_114_1 = {
  umbralSMMLV: 10,
  /** Comparación estricta: exonera a quien devengue MENOS de 10 SMMLV. */
  comparacion: 'menor_estricto',
  exonera: ['salud_empleador', 'sena', 'icbf'],
  noExonera: ['pension_empleador', 'arl', 'ccf'],
  beneficiarios:
    'Sociedades y personas jurídicas declarantes de renta; personas naturales empleadoras con 2 o más trabajadores.',
} as const;

/* ─────────────────────── Franja por fecha ─────────────────────── */

/** Última franja de la tabla cuyo `desde` ya se cumplió en `fecha`. */
export function franjaVigente<T extends { readonly desde: string }>(
  tabla: readonly T[],
  fecha?: FechaLike,
): T {
  const iso = fechaISO(fecha);
  let elegida = tabla[0];
  for (const f of tabla) if (f.desde <= iso) elegida = f;
  return elegida;
}

/* ────────────────────── Cifras del periodo ────────────────────── */

/** Tasa anual de intereses a las cesantías — Ley 52/1975 art. 1. */
export const TASA_INTERESES_CESANTIAS = 0.12;

/** Tarifas de aportes que no dependen del salario ni del año. */
const PILA = {
  salud: { empleador: 0.085, empleado: 0.04 }, // Ley 100/1993 Art.204 — empleado: tarifa hasta 3 SMMLV desde 2027
  pension: { empleador: 0.12, empleado: 0.04 }, // Ley 100/1993 Art.20
  /** Valor INICIAL clase I, Decreto 1772/1994 art. 13. El 0,348% es el mínimo por reclasificación. */
  arlClaseI: { empleador: ARL_TARIFAS.I.inicial, empleado: 0 },
  ccf: { empleador: 0.04, empleado: 0 }, // Ley 21/1982 — NO exonerada
  sena: { empleador: 0.02, empleado: 0 }, // exonerable, Art. 114-1 E.T.
  icbf: { empleador: 0.03, empleado: 0 }, // exonerable, Art. 114-1 E.T.
} as const;

/**
 * Recargos que NO cambian con la reforma laboral.
 * El dominical/festivo vive en RECARGO_DOMINICAL_GRADUALIDAD porque es
 * escalonado; los combinados (dominical nocturno, extras en dominical) los
 * deriva `recargosVigentes()` en calc.ts sumando el dominical de la fecha.
 */
const RECARGOS = {
  heDiurna: 0.25, // Art. 168 CST — hora extra diurna
  heNocturna: 0.75, // Art. 168 CST — hora extra nocturna
  // Art. 168 CST. Ley 2466/2025 art. 10 movió la jornada nocturna a las
  // 7:00 p.m. (antes 9:00 p.m.) desde el 25-dic-2025; el porcentaje sigue en 35 %.
  recargoNocturno: 0.35,
} as const;

/** Provisión mensual; cada componente se redondea antes de sumar. */
export function provisionMensual(salario: number, auxTransporte: number) {
  const base = salario + auxTransporte;
  const prima = Math.round(base / 12); // 30 días/año · Art. 306 CST mod. Ley 1788/2016
  const cesantias = Math.round(base / 12); // 1 mes/año · Art. 249 CST · Ley 50/1990
  const intereses = Math.round((base / 12) * TASA_INTERESES_CESANTIAS); // 12 % ANUAL · Ley 52/1975
  const vacaciones = Math.round(salario / 24); // 15 días hábiles/año · Art. 186 CST (solo salario)
  return { prima, cesantias, intereses, vacaciones, total: prima + cesantias + intereses + vacaciones };
}

/**
 * Cifras normativas del periodo de `fecha` (por defecto hoy en America/Bogota).
 * Lanza `RangeError` si el año no tiene SMMLV o auxilio expedidos: nunca se
 * liquida con las cifras de otro año.
 */
export function normativaVigente(fecha?: FechaLike) {
  const iso = fechaISO(fecha);
  const anio = anioDe(iso);
  const SMMLV = exigirParametro('SMMLV', anio);
  const AUX_TRANSPORTE = exigirParametro('AUXILIO_TRANSPORTE', anio);
  const uvt = parametroAnual('UVT', anio);
  const jornada = franjaVigente(JORNADA_GRADUALIDAD, iso);
  const exoneracion = reglaExoneracion114_1(iso);

  // Aportes del empleador al mínimo: pensión + ARL I + caja, más salud, SENA e
  // ICBF según la condición del empleador.
  const fijosEmpleador =
    PILA.pension.empleador + PILA.arlClaseI.empleador + PILA.ccf.empleador;
  const exonerablesAlMinimo = (beneficiario: boolean) => {
    const a = aportesExonerables({
      devengadoMes: SMMLV,
      baseSalud: SMMLV,
      baseParafiscal: SMMLV,
      beneficiario,
      fecha: iso,
    });
    return a.salud + a.icbf + a.sena;
  };
  const empleadorTotal = Math.round(SMMLV * fijosEmpleador + exonerablesAlMinimo(true));
  const prov = provisionMensual(SMMLV, AUX_TRANSPORTE);

  return {
    ANIO: anio,
    SMMLV,
    AUX_TRANSPORTE,
    TOTAL_MINIMO: SMMLV + AUX_TRANSPORTE,

    /** Ley 2101/2021. Ver JORNADA_GRADUALIDAD. */
    JORNADA_SEMANAL: jornada.horasSemana as number,
    HORAS_MES: jornada.divisorMes as number,
    HORA_ORDINARIA: Math.round(SMMLV / jornada.divisorMes),

    LIM_AUX_TRANSPORTE: TOPE_AUXILIO_SMMLV * SMMLV,
    /** Umbral de la exoneración del Art. 114-1 E.T.: 10 SMMLV; 3 desde 2027. */
    LIM_EXENTO_PARAFISCAL: exoneracion.umbralSmmlv * SMMLV,
    EXONERACION: exoneracion,

    /** null = N/D: sin resolución expedida no hay UVT para liquidar. */
    UVT: valorParaLiquidar('UVT', anio),
    /** Cifra de un proyecto de resolución: sólo para mostrarla rotulada. */
    UVT_PROYECTO: uvt?.estado === 'proyecto' ? uvt.valorCop : null,

    PILA,

    /** Aportes al SMMLV, 30 días. `empleadorTotal` = empleador beneficiario. */
    PILA_AL_SMMLV: {
      empleadorTotal,
      empleadorTotalSinExoneracion: Math.round(SMMLV * fijosEmpleador + exonerablesAlMinimo(false)),
      empleadoTotal: Math.round(SMMLV * (PILA.salud.empleado + PILA.pension.empleado)),
    },

    RECARGOS,
    /** Recargo dominical y festivo de la fecha (Ley 2466/2025). */
    RECARGO_DOMINICAL: franjaVigente(RECARGO_DOMINICAL_GRADUALIDAD, iso).recargo as number,

    /** Provisión mensual al mínimo: salario + auxilio (vacaciones sólo salario). */
    PRESTACIONES: {
      primaMensual: prov.prima,
      cesantiasMensual: prov.cesantias,
      interesesCesMensual: prov.intereses,
      vacacionesMensual: prov.vacaciones,
      totalMensual: prov.total,
    },

    /** Devengado + aportes del empleador beneficiario + provisiones, al mínimo. */
    COSTO_REAL_EMPLEADO_MES: SMMLV + AUX_TRANSPORTE + empleadorTotal + prov.total,

    /** Norma de cada cifra anual, para la nota gris de la pantalla. */
    NORMAS: {
      SMMLV: parametroAnual('SMMLV', anio)?.norma ?? '',
      AUX_TRANSPORTE: parametroAnual('AUXILIO_TRANSPORTE', anio)?.norma ?? '',
      UVT: uvt?.norma ?? '',
    },
  };
}

export type NormativaPeriodo = ReturnType<typeof normativaVigente>;

/** Cifras de 2026 al cierre del año (jornada de 42 h, dominical del 90 %). */
export const NORMATIVA_2026: NormativaPeriodo = normativaVigente('2026-12-31');
