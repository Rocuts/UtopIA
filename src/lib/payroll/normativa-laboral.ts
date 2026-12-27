// ---------------------------------------------------------------------------
// normativa-laboral.ts — Reglas laborales y de aportes que dependen de la FECHA
// ---------------------------------------------------------------------------
// Módulo puro (servidor y cliente). SMMLV, auxilio de transporte y UVT salen de
// `@/lib/normativa/parametros-anuales`; aquí viven las TARIFAS y UMBRALES que
// cambian por reforma, resueltos por la fecha del hecho que se liquida.
//
// Verificación (27-dic-2026). Lo marcado `secundaria` no se contrastó con el
// Diario Oficial: se confirmó en varias fuentes independientes coincidentes.
//
//   Ley 2646 de 2026 (sancionada el 24-dic-2026), desde el 01-ene-2027:
//   · Art. 114-1 E.T.: exoneración hasta 3 SMMLV (antes: menos de 10). Por
//     encima, el empleador beneficiario paga SÓLO sobre el exceso 15 % salud,
//     5 % ICBF y 3 % SENA. Persona natural: beneficiaria con 2 a 5 trabajadores.
//       https://www.minhacienda.gov.co/documents/d/portal/texto-definitivo-pl-328-26s-477-26c-rescate-firmado-cleaned
//       https://www.bu.com.co/sites/default/files/2026-12/Newsflash_Reforma_tributaria_Ley_Rescate_Fiscal_vfinal.pdf
//       https://actualicese.com/cambios-para-empresarios-ley-de-rescate-economico/
//   · Art. 204 Ley 100/1993: salud del trabajador dependiente por tramos, 4 %
//     a 6,5 %, sobre la totalidad del IBC.
//       https://chapmanwilches.com/ley-de-rescate-economico-supera-su-tramite-en-el-congreso-principales-cambios-tributarios-tras-la-conciliacion/
//       https://actualicese.com/cotizacion-salud-dependientes-independientes/
//       https://www.laboraldia.com/2026/12/reformatributaria-mas-descuentos-para.html
//     (Las tablas distintas que circulan son del proyecto o de las ponencias.)
//   · Independientes por encima de 3 SMMLV: las fuentes NO coinciden (tope de
//     14 % o 15 %; inicio en enero o abril) ⇒ N/D.
//
//   Fondo de Solidaridad Pensional: Ley 797/2003 arts. 7 y 8 hasta el
//   31-mar-2027. La Ley 2381 de 2024 rige desde el 01-abr-2027 (C-264/2026 y
//   Auto 1532/2026), con incidente de impacto fiscal y régimen de transición
//   pendientes de definir ⇒ desde esa fecha la tarifa es N/D.
//       https://www.gerencie.com/fondo-de-solidaridad-pensional.html
//       https://www.elheraldo.co/economia/2026/12/15/corte-constitucional-niega-peticion-de-colpensiones-y-mantiene-fecha-de-entrada-en-vigor-de-la-reforma-pensional-en-2027/
// ---------------------------------------------------------------------------

import { exigirParametro } from '@/lib/normativa/parametros-anuales';

export type FechaLike = Date | string;

const FORMATO_BOGOTA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * `AAAA-MM-DD` en America/Bogota. Sin argumento, hoy. Las fechas civiles se
 * pasan como texto (`AAAA-MM-DD` o `AAAA-MM`); un `Date` es un instante.
 */
export function fechaISO(fecha: FechaLike = new Date()): string {
  if (typeof fecha !== 'string') return FORMATO_BOGOTA.format(fecha);
  if (/^\d{4}-\d{2}$/.test(fecha)) return `${fecha}-01`;
  if (/^\d{4}-\d{2}-\d{2}/.test(fecha)) return fecha.slice(0, 10);
  throw new RangeError(`Fecha no válida: «${fecha}». Use AAAA-MM-DD.`);
}

export function anioDe(fecha?: FechaLike): number {
  return Number(fechaISO(fecha).slice(0, 4));
}

/** SMMLV del año del hecho. Lanza si el año no tiene norma expedida. */
export function smmlvEn(fecha?: FechaLike): number {
  return exigirParametro('SMMLV', anioDe(fecha));
}

/** Auxilio de transporte mensual del año del hecho. */
export function auxilioTransporteEn(fecha?: FechaLike): number {
  return exigirParametro('AUXILIO_TRANSPORTE', anioDe(fecha));
}

/** Tope del auxilio de transporte: devengar hasta 2 SMMLV. */
export const TOPE_AUXILIO_SMMLV = 2;
/** Tope del IBC de seguridad social — Ley 100/1993 art. 18 (mod. Ley 797/2003). */
export const TOPE_IBC_SMMLV = 25;
/** Desde esta base se aporta al Fondo de Solidaridad Pensional. */
export const FSP_DESDE_SMMLV = 4;

/** Año desde el que rigen los cambios de aportes de la Ley 2646 de 2026. */
export const ANIO_LEY_2646 = 2027;
export const NOTA_VERIFICACION_LEY_2646 =
  'Ley 2646 de 2026: tarifas confirmadas en fuentes secundarias coincidentes, no en el Diario Oficial. Verifíquelas con su operador PILA antes de pagar.';

export const NOTA_CONDICION_114_1_2027 =
  'Desde 2027 el empleador persona natural sólo accede a la exoneración si tiene entre 2 y 5 trabajadores, según fuentes secundarias. Confirme que la condición declarada sigue vigente.';

/* ─────────────── Exoneración de aportes — Art. 114-1 E.T. ─────────────── */

/** Tarifas plenas a cargo del empleador (sin exoneración). */
export const TARIFAS_PLENAS_EMPLEADOR = { salud: 0.085, icbf: 0.03, sena: 0.02 } as const;

export interface ReglaExoneracion {
  umbralSmmlv: number;
  /** true: exonera HASTA el umbral, incluido; false: MENOS del umbral. */
  incluyeUmbral: boolean;
  /** Tarifas sobre lo que excede el umbral; null = se paga la tarifa plena. */
  marginal: { salud: number; icbf: number; sena: number } | null;
  norma: string;
  verificacion: 'primaria' | 'secundaria';
}

export function reglaExoneracion114_1(fecha?: FechaLike): ReglaExoneracion {
  return anioDe(fecha) >= ANIO_LEY_2646
    ? {
        umbralSmmlv: 3,
        incluyeUmbral: true,
        marginal: { salud: 0.15, icbf: 0.05, sena: 0.03 },
        norma: 'Art. 114-1 E.T., mod. Ley 2646 de 2026',
        verificacion: 'secundaria',
      }
    : {
        umbralSmmlv: 10,
        incluyeUmbral: false,
        marginal: null,
        norma: 'Art. 114-1 E.T.',
        verificacion: 'primaria',
      };
}

/** ¿Lo devengado en el mes queda totalmente exonerado (empleador beneficiario)? */
export function devengoExonerado(devengadoMes: number, fecha?: FechaLike): boolean {
  const regla = reglaExoneracion114_1(fecha);
  const umbral = regla.umbralSmmlv * smmlvEn(fecha);
  return regla.incluyeUmbral ? devengadoMes <= umbral : devengadoMes < umbral;
}

export interface AportesExonerables {
  modalidad: 'exonerado' | 'parcial' | 'pleno';
  salud: number;
  icbf: number;
  sena: number;
}

/**
 * Salud del empleador, ICBF y SENA del mes.
 * `baseSalud` lleva el tope de 25 SMMLV; `baseParafiscal` no.
 * `proporcion` = días cotizados / 30 (prorratea el umbral del exceso).
 */
export function aportesExonerables(args: {
  devengadoMes: number;
  baseSalud: number;
  baseParafiscal: number;
  beneficiario: boolean;
  /** Salario integral: nunca queda totalmente exonerado (≥ 13 SMMLV). */
  integral?: boolean;
  proporcion?: number;
  fecha?: FechaLike;
}): AportesExonerables {
  const { devengadoMes, baseSalud, baseParafiscal, beneficiario, integral, proporcion = 1, fecha } = args;
  if (beneficiario && !integral && devengoExonerado(devengadoMes, fecha)) {
    return { modalidad: 'exonerado', salud: 0, icbf: 0, sena: 0 };
  }
  const regla = reglaExoneracion114_1(fecha);
  if (beneficiario && regla.marginal) {
    const umbral = regla.umbralSmmlv * smmlvEn(fecha) * proporcion;
    const excesoSalud = Math.max(0, baseSalud - umbral);
    const excesoParafiscal = Math.max(0, baseParafiscal - umbral);
    return {
      modalidad: 'parcial',
      salud: excesoSalud * regla.marginal.salud,
      icbf: excesoParafiscal * regla.marginal.icbf,
      sena: excesoParafiscal * regla.marginal.sena,
    };
  }
  return {
    modalidad: 'pleno',
    salud: baseSalud * TARIFAS_PLENAS_EMPLEADOR.salud,
    icbf: baseParafiscal * TARIFAS_PLENAS_EMPLEADOR.icbf,
    sena: baseParafiscal * TARIFAS_PLENAS_EMPLEADOR.sena,
  };
}

/* ───────────────────── Salud a cargo de la persona ───────────────────── */

/** Tramos del dependiente desde 2027 (IBC mensual en SMMLV, límite incluido). */
export const TRAMOS_SALUD_DEPENDIENTE_2027 = [
  { hastaSmmlv: 3, tarifa: 0.04 },
  { hastaSmmlv: 4, tarifa: 0.045 },
  { hastaSmmlv: 10, tarifa: 0.055 },
  { hastaSmmlv: 20, tarifa: 0.06 },
  { hastaSmmlv: TOPE_IBC_SMMLV, tarifa: 0.065 },
] as const;

/** Tarifa de salud del trabajador sobre TODO su IBC. `ibcMes` = mes completo. */
export function tarifaSaludTrabajador(ibcMes: number, fecha?: FechaLike): number {
  if (anioDe(fecha) < ANIO_LEY_2646) return 0.04;
  const smmlv = smmlvEn(fecha);
  const tramo = TRAMOS_SALUD_DEPENDIENTE_2027.find((t) => ibcMes <= t.hastaSmmlv * smmlv);
  return (tramo ?? TRAMOS_SALUD_DEPENDIENTE_2027[TRAMOS_SALUD_DEPENDIENTE_2027.length - 1]).tarifa;
}

export interface TarifaConMotivo {
  /** null = N/D (ver `motivo`); 0 = no aplica. */
  tarifa: number | null;
  norma: string;
  motivo: string | null;
}

/** Tarifa de salud del independiente. N/D desde 2027 si la base supera 3 SMMLV. */
export function tarifaSaludIndependiente(baseMes: number, fecha?: FechaLike): TarifaConMotivo {
  const anio = anioDe(fecha);
  if (anio < ANIO_LEY_2646 || baseMes <= 3 * smmlvEn(fecha)) {
    return { tarifa: 0.125, norma: 'Ley 100/1993 art. 204', motivo: null };
  }
  return {
    tarifa: null,
    norma: 'Ley 2646 de 2026',
    motivo:
      'Salud N/D: la Ley 2646 de 2026 sube la tarifa del independiente cuya base supera 3 SMMLV y las fuentes no coinciden en los tramos ni en la fecha de inicio.',
  };
}

/* ────────────── Fondo de Solidaridad Pensional ────────────── */

export const FECHA_REFORMA_PENSIONAL = '2027-04-01';

/** Tarifa del FSP sobre el IBC (mes completo). */
export function tarifaFondoSolidaridad(ibcMes: number, fecha?: FechaLike): TarifaConMotivo {
  const smmlv = smmlvEn(fecha);
  const norma = 'Ley 797/2003 arts. 7 y 8';
  if (ibcMes < FSP_DESDE_SMMLV * smmlv) return { tarifa: 0, norma, motivo: null };
  if (fechaISO(fecha) >= FECHA_REFORMA_PENSIONAL) {
    return {
      tarifa: null,
      norma: 'Ley 2381 de 2024',
      motivo:
        'Fondo de Solidaridad Pensional N/D: la base llega a 4 SMMLV y desde el 1 de abril de 2027 rige la reforma pensional (Ley 2381 de 2024), con tarifas y régimen de transición por confirmar.',
    };
  }
  const tarifa =
    ibcMes < 16 * smmlv ? 0.01
    : ibcMes < 17 * smmlv ? 0.012
    : ibcMes < 18 * smmlv ? 0.014
    : ibcMes < 19 * smmlv ? 0.016
    : ibcMes <= 20 * smmlv ? 0.018
    : 0.02;
  return { tarifa, norma, motivo: null };
}

/* ───────────────────── Próximos cambios ───────────────────── */

export interface CambioLaboral {
  desde: string;
  es: string;
  en: string;
}

const CAMBIOS: readonly CambioLaboral[] = [
  {
    desde: '2027-01-01',
    es: 'Suben el salario mínimo y el auxilio de transporte (Decretos 1985 y 1986 de 2026). La exoneración del Art. 114-1 baja a 3 SMMLV y la salud del trabajador sube por tramos por encima de ese salario (Ley 2646 de 2026).',
    en: 'The minimum wage and transport allowance go up (Decrees 1985 and 1986 of 2026). The Art. 114-1 exemption drops to 3 minimum wages, and employee health contributions rise in brackets above that salary (Law 2646 of 2026).',
  },
  {
    desde: FECHA_REFORMA_PENSIONAL,
    es: 'Entra en vigor la reforma pensional (Ley 2381 de 2024), según la Corte Constitucional. Cambia el Fondo de Solidaridad Pensional desde 4 SMMLV.',
    en: 'The pension reform (Law 2381 of 2024) takes effect, per the Constitutional Court. The Pension Solidarity Fund changes from 4 minimum wages up.',
  },
  {
    desde: '2027-07-01',
    es: 'El recargo por trabajar domingo o festivo pasa del 90 % al 100 % (Ley 2466 de 2025).',
    en: 'The surcharge for working on Sundays or holidays goes from 90% to 100% (Law 2466 of 2025).',
  },
];

/** Cambios ya definidos con fecha posterior a la indicada. */
export function cambiosLaboralesProximos(fecha?: FechaLike): CambioLaboral[] {
  const iso = fechaISO(fecha);
  return CAMBIOS.filter((c) => c.desde > iso);
}

/* ───────────────────── Plazos de cesantías ───────────────────── */

function habilAnterior(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Plazos de las cesantías causadas en `anioCausacion`: intereses a 31 de enero
 * (Ley 52/1975) y consignación al fondo a 14 de febrero (Ley 50/1990 art. 99).
 * `recomendado` es el día hábil anterior cuando el plazo cae en fin de semana:
 * las fuentes no coinciden en si el vencimiento se traslada al lunes.
 */
export function plazosCesantias(anioCausacion: number) {
  const intereses = `${anioCausacion + 1}-01-31`;
  const consignacion = `${anioCausacion + 1}-02-14`;
  return {
    intereses: { limite: intereses, recomendado: habilAnterior(intereses) },
    consignacion: { limite: consignacion, recomendado: habilAnterior(consignacion) },
  };
}
