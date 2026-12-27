/**
 * Lógica de cálculo de nómina y liquidación — Contabilidad Pyme.
 * Funciones puras sobre `normativaVigente(fecha)`. Sin estado, sin efectos.
 * Todas reciben la fecha del hecho; por defecto, hoy en America/Bogota.
 *
 * ⚠ MÓDULO NO MONTADO (contab-nomina-22, auditoría 2026-09-24). Ninguna ruta ni
 * componente de producción importa `src/modules/pyme`: el cálculo de nómina
 * en producción es `src/lib/payroll` (/api/pyme/empleados). Este módulo NO es
 * referencia normativa. Antes de montarlo hay que corregir, con fuente:
 *   (a) `liquidacion` calcula prima y cesantías sobre TODA la antigüedad y
 *       vacaciones como si no se hubiera tomado ninguna. Para una liquidación
 *       real use `liquidacionContrato`, que liquida por fechas sólo lo
 *       pendiente de cada concepto.
 *   (b) `incapacidadComun` paga 66,67 % sin piso de SMMLV diario y sin el
 *       tramo del 50 % desde el día 91.
 *   (c) el IBC excluye horas extra y recargos (factores salariales).
 *   (d) el Fondo de Solidaridad Pensional es N/D desde el 1-abr-2027 (reforma
 *       pensional) para bases desde 4 SMMLV: el neto queda incompleto.
 * La prueba `__tests__/modulo-no-montado.test.ts` falla si alguien lo importa
 * fuera del módulo, para que esa corrección no se salte.
 *
 * Se ubica en `data/` (capa de datos = constantes + cálculos derivados) para
 * respetar el alcance de 3 directorios del módulo (components/ design/ data/).
 *
 * Las normas escalonadas (recargo dominical de la Ley 2466/2025, jornada de la
 * Ley 2101/2021) se resuelven POR FECHA: una liquidación retroactiva debe usar
 * la franja vigente el día en que se causó el hecho, no la de hoy.
 *
 * Verificación normativa: 27 de diciembre de 2026.
 */
import {
  NORMATIVA_2026,
  JORNADA_GRADUALIDAD,
  RECARGO_DOMINICAL_GRADUALIDAD,
  EXONERACION_114_1,
  TASA_INTERESES_CESANTIAS,
  franjaVigente,
  normativaVigente,
  provisionMensual,
} from './normativa2026';
import { valorParaLiquidar } from '@/lib/normativa/parametros-anuales';
import {
  NOTA_VERIFICACION_LEY_2646,
  TOPE_AUXILIO_SMMLV,
  TOPE_IBC_SMMLV,
  anioDe,
  aportesExonerables,
  auxilioTransporteEn,
  fechaISO,
  smmlvEn,
  tarifaFondoSolidaridad,
  tarifaSaludTrabajador,
  type FechaLike,
} from '@/lib/payroll/normativa-laboral';

export type { FechaLike } from '@/lib/payroll/normativa-laboral';
export { TASA_INTERESES_CESANTIAS } from './normativa2026';

/** Recargos del Art. 168 CST: no dependen del año. */
const RECARGOS_168 = NORMATIVA_2026.RECARGOS;

/** 10 SMMLV de 2026 — umbral del Art. 114-1 E.T. hasta el 31-dic-2026. */
export const DIEZ_SMMLV = NORMATIVA_2026.SMMLV * EXONERACION_114_1.umbralSMMLV;

/* ─────────────────────── Resolución por fecha ─────────────────────── */

/**
 * Recargo por trabajo en domingo o festivo vigente en `fecha`.
 * Ley 2466/2025 art. 14 (mod. Art. 179 CST): 80 % desde el 1-jul-2025,
 * 90 % desde el 1-jul-2026, 100 % desde el 1-jul-2027. Antes: 75 %.
 */
export function recargoDominicalVigente(fecha?: FechaLike): number {
  return franjaVigente(RECARGO_DOMINICAL_GRADUALIDAD, fecha).recargo;
}

/** Jornada máxima semanal vigente en `fecha` (Ley 2101/2021). */
export function horasSemanaVigentes(fecha?: FechaLike): number {
  return franjaVigente(JORNADA_GRADUALIDAD, fecha).horasSemana;
}

/**
 * Divisor mensual para obtener el valor de la hora ordinaria a partir del
 * salario MENSUAL: (horas/semana ÷ 6) × 30. 220 hasta el 14-jul-2026,
 * 210 desde el 15-jul-2026.
 */
export function divisorHorasMes(fecha?: FechaLike): number {
  return franjaVigente(JORNADA_GRADUALIDAD, fecha).divisorMes;
}

/** Valor de la hora ordinaria = salario mensual ÷ divisor de la jornada vigente. */
export function horaOrdinaria(salario?: number, fecha?: FechaLike): number {
  return (salario ?? smmlvEn(fecha)) / divisorHorasMes(fecha);
}

/* ───────────────────────── Formato peso/tasa ───────────────────────── */

/** $1.234.567 (entero) o $1.234.567,89 (con decimales). Punto miles, coma decimal. */
export function formatCOP(value: number, decimals = false): string {
  const neg = value < 0;
  const abs = Math.abs(value);
  if (decimals) {
    const [int, dec] = abs.toFixed(2).split('.');
    const intFmt = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${neg ? '-' : ''}$${intFmt},${dec}`;
  }
  const intFmt = String(Math.round(abs)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${neg ? '-' : ''}$${intFmt}`;
}

/** 8,5% · 0,522% · 12% — coma decimal, sin ceros sobrantes. */
export function formatRate(frac: number): string {
  const pct = frac * 100;
  const s = Number.isInteger(pct)
    ? String(pct)
    : pct.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  return `${s.replace('.', ',')}%`;
}

/* ───────────────────────────── IBC ───────────────────────────── */

/** IBC del mes completo: salario con piso de 1 SMMLV y tope de 25 SMMLV del año. */
function ibcMes(salario: number, fecha?: FechaLike): number {
  const smmlv = smmlvEn(fecha);
  return Math.min(Math.max(smmlv, salario), TOPE_IBC_SMMLV * smmlv);
}

/**
 * IBC = salario (entre 1 y 25 SMMLV del año) × (díasCotizados / 30).
 * El auxilio de transporte NO entra en el IBC.
 */
export function ibc(salario: number, diasCotizados = 30, fecha?: FechaLike): number {
  return ibcMes(salario, fecha) * (diasCotizados / 30);
}

/* ──────────────────────────── PILA ──────────────────────────── */

export interface PilaEmpleadorDesglose {
  ibc: number;
  salud: number;
  pension: number;
  arl: number;
  ccf: number;
  sena: number;
  icbf: number;
  total: number;
  /**
   * true → aplica la exoneración del Art. 114-1 E.T.: no se pagan salud del
   * empleador (8,5 %), SENA (2 %) ni ICBF (3 %).
   */
  exentoParafiscal: boolean;
  /**
   * true → desde 2027 el trabajador supera 3 SMMLV: salud 15 %, ICBF 5 % y
   * SENA 3 % SÓLO sobre el exceso (Ley 2646 de 2026).
   */
  exoneracionParcial: boolean;
}

export interface PilaEmpleadorOpciones {
  /**
   * ¿El empleador es beneficiario del Art. 114-1 E.T.? (sociedad o persona
   * jurídica declarante de renta, o persona natural con 2 o más trabajadores).
   * Por defecto `true`: es el caso típico de la pyme. Si se pone en `false`
   * se pagan salud 8,5 %, SENA 2 % e ICBF 3 % completos.
   */
  exoneradoArt114_1?: boolean;
  /** Tarifa ARL. Por defecto el valor inicial de la clase I (0,522 %). */
  tarifaArl?: number;
  /** Fecha del periodo cotizado. Por defecto, hoy. */
  fecha?: FechaLike;
}

/**
 * PILA a cargo del empleador.
 *
 * Sin exoneración: IBC × (salud 8,5 % + pensión 12 % + ARL 0,522 % + CCF 4 %
 *   + SENA 2 % + ICBF 3 %) = 30,022 % ⇒ $525.657 al SMMLV (30 días).
 * Con exoneración del Art. 114-1 E.T. (trabajador que devenga MENOS de 10
 *   SMMLV; desde 2027, HASTA 3 SMMLV): quedan pensión 12 % + ARL 0,522 % + CCF 4 % = 16,522 % ⇒ $289.285.
 *
 * La exoneración es CONJUNTA (salud del empleador + SENA + ICBF): no existe el
 * caso de exonerar parafiscales y seguir cobrando el 8,5 % de salud.
 * Pensión, ARL y caja de compensación (Ley 21/1982) NUNCA se exoneran.
 *
 * En el límite exacto de 10 SMMLV (2026) los aportes SÍ se pagan; en el límite
 * exacto de 3 SMMLV (2027) no: el texto exonera a quien devengue "hasta" 3.
 */
export function pilaEmpleador(
  salario: number,
  diasCotizados = 30,
  opciones: PilaEmpleadorOpciones = {},
): PilaEmpleadorDesglose {
  const { exoneradoArt114_1 = true, fecha } = opciones;
  const { PILA: p } = normativaVigente(fecha);
  const proporcion = diasCotizados / 30;
  const base = ibc(salario, diasCotizados, fecha);
  // Los parafiscales se liquidan sobre la nómina, sin el tope de 25 SMMLV.
  const baseParafiscal = Math.max(smmlvEn(fecha), salario) * proporcion;

  const { modalidad, salud, sena, icbf } = aportesExonerables({
    devengadoMes: salario,
    baseSalud: base,
    baseParafiscal,
    beneficiario: exoneradoArt114_1,
    proporcion,
    fecha,
  });

  const pension = base * p.pension.empleador;
  const arl = base * (opciones.tarifaArl ?? p.arlClaseI.empleador);
  const ccf = baseParafiscal * p.ccf.empleador;

  return {
    ibc: base,
    salud,
    pension,
    arl,
    ccf,
    sena,
    icbf,
    total: salud + pension + arl + ccf + sena + icbf,
    exentoParafiscal: modalidad === 'exonerado',
    exoneracionParcial: modalidad === 'parcial',
  };
}

export interface PilaEmpleadoDesglose {
  ibc: number;
  salud: number;
  /** Tarifa de salud aplicada: 4 %; desde 2027, 4 % a 6,5 % según el IBC. */
  tarifaSalud: number;
  pension: number;
  /** Fondo de Solidaridad Pensional; null = N/D (no incluido en el total). */
  fsp: number | null;
  total: number;
  /** Motivo por el que el total está incompleto, o null. */
  motivoIncompleto: string | null;
}

/**
 * Aportes a cargo del empleado: salud + pensión 4 % + Fondo de Solidaridad
 * Pensional desde 4 SMMLV. Al SMMLV son el 8 % del IBC. El tramo se decide con
 * el salario del mes completo, no con el prorrateado por días.
 */
export function pilaEmpleado(
  salario: number,
  diasCotizados = 30,
  fecha?: FechaLike,
): PilaEmpleadoDesglose {
  const mes = ibcMes(salario, fecha);
  const base = ibc(salario, diasCotizados, fecha);
  const tarifaSalud = tarifaSaludTrabajador(mes, fecha);
  const { tarifa: tarifaFsp, motivo } = tarifaFondoSolidaridad(mes, fecha);
  const salud = base * tarifaSalud;
  const pension = base * normativaVigente(fecha).PILA.pension.empleado;
  const fsp = tarifaFsp === null ? null : base * tarifaFsp;
  return {
    ibc: base,
    salud,
    tarifaSalud,
    pension,
    fsp,
    total: salud + pension + (fsp ?? 0),
    motivoIncompleto: motivo,
  };
}

/* ─────────────────────────── Recargos ─────────────────────────── */

export interface RecargosVigentes {
  /** Hora extra diurna, Art. 168 CST. */
  heDiurna: number;
  /** Hora extra nocturna, Art. 168 CST. */
  heNocturna: number;
  /** Recargo nocturno (no es hora extra), Art. 168 CST. Jornada nocturna 7 p.m.–6 a.m. */
  recargoNocturno: number;
  /** Dominical/festivo diurno, Art. 179 CST mod. Ley 2466/2025 — escalonado. */
  dominicalDiurno: number;
  /** Dominical nocturno = dominical + 35 %. Hoy 125 %. */
  dominicalNocturno: number;
  /** Hora extra diurna en dominical = dominical + 25 %. Hoy 115 %. */
  heDominicalDiurna: number;
  /** Hora extra nocturna en dominical = dominical + 75 %. Hoy 165 %. */
  heDominicalNocturna: number;
}

/**
 * Recargos vigentes en `fecha`. Los combinados se derivan sumando el recargo
 * dominical de la franja (Ley 2466/2025) con el recargo del Art. 168 CST.
 * Al 7-ago-2026: dominical 90 %, dominical nocturno 125 %, extra diurna
 * dominical 115 %, extra nocturna dominical 165 %.
 */
export function recargosVigentes(fecha?: FechaLike): RecargosVigentes {
  const dominicalDiurno = recargoDominicalVigente(fecha);
  const { heDiurna, heNocturna, recargoNocturno } = RECARGOS_168;
  return {
    heDiurna,
    heNocturna,
    recargoNocturno,
    dominicalDiurno,
    dominicalNocturno: dominicalDiurno + recargoNocturno,
    heDominicalDiurna: dominicalDiurno + heDiurna,
    heDominicalNocturna: dominicalDiurno + heNocturna,
  };
}

export interface RecargoHoraTarifas {
  extraDiurna: number;
  extraNocturna: number;
  nocturna: number;
  dominicalDiurna: number;
  dominicalNocturna: number;
  extraDominicalDiurna: number;
  extraDominicalNocturna: number;
}

/**
 * Tarifas de referencia POR HORA (lo que vale la hora ya recargada) = hora × (1 + factor).
 * Al SMMLV y a 7-ago-2026 (hora ordinaria $8.338): extra diurna $10.423,
 * extra nocturna $14.592, nocturna $11.256, dominical diurna $15.842,
 * dominical nocturna $18.761, extra diurna dominical $17.927,
 * extra nocturna dominical $22.096.
 */
export function recargosHora(fecha?: FechaLike, salario?: number): RecargoHoraTarifas {
  const hora = horaOrdinaria(salario, fecha);
  const r = recargosVigentes(fecha);
  return {
    extraDiurna: hora * (1 + r.heDiurna),
    extraNocturna: hora * (1 + r.heNocturna),
    nocturna: hora * (1 + r.recargoNocturno),
    dominicalDiurna: hora * (1 + r.dominicalDiurno),
    dominicalNocturna: hora * (1 + r.dominicalNocturno),
    extraDominicalDiurna: hora * (1 + r.heDominicalDiurna),
    extraDominicalNocturna: hora * (1 + r.heDominicalNocturna),
  };
}

/** Hora extra diurna = horaOrdinaria × 1.25 (valor pagado por hora). */
export function horaExtraDiurna(fecha?: FechaLike, salario?: number): number {
  return horaOrdinaria(salario, fecha) * (1 + RECARGOS_168.heDiurna);
}
/** Hora extra nocturna = horaOrdinaria × 1.75. */
export function horaExtraNocturna(fecha?: FechaLike, salario?: number): number {
  return horaOrdinaria(salario, fecha) * (1 + RECARGOS_168.heNocturna);
}
/** Recargo nocturno = horaOrdinaria × 0.35 (sobre la hora, NO es hora extra). */
export function recargoNocturno(fecha?: FechaLike, salario?: number): number {
  return horaOrdinaria(salario, fecha) * RECARGOS_168.recargoNocturno;
}

/**
 * Recargo por un día dominical o festivo trabajado = (salario / 30) × recargo
 * vigente en la fecha del domingo trabajado (90 % desde el 1-jul-2026,
 * Ley 2466/2025 art. 14; 80 % entre el 1-jul-2025 y el 30-jun-2026).
 * Es solo el RECARGO: el salario ordinario del día se paga aparte (Art. 179 CST).
 */
export function dominicalDiurnoDia(salario: number, fecha?: FechaLike): number {
  return (salario / 30) * recargoDominicalVigente(fecha);
}

/* ───────────────────────── Incapacidad ───────────────────────── */

export interface IncapacidadComun {
  diasEmpleador: number;
  diasEps: number;
  pagaEmpleador: number;
  pagaEps: number;
  total: number;
}

/**
 * Incapacidad por enfermedad común al 66,67% del salario diario:
 * días 1-2 los paga el empleador; día 3+ la EPS.
 * (Para accidente laboral / ATEL NO se calcula aquí — la UI muestra aviso.)
 */
export function incapacidadComun(salario: number, dias: number): IncapacidadComun {
  const diario = salario / 30;
  const tasa = 0.6667;
  const diasEmpleador = Math.min(Math.max(dias, 0), 2);
  const diasEps = Math.max(0, dias - 2);
  const pagaEmpleador = diario * tasa * diasEmpleador;
  const pagaEps = diario * tasa * diasEps;
  return { diasEmpleador, diasEps, pagaEmpleador, pagaEps, total: pagaEmpleador + pagaEps };
}

/* ─────────────────── Auxilio de transporte y provisiones ─────────────────── */

/** Auxilio de transporte del año: aplica si el salario ≤ 2 SMMLV; si no, $0. */
export function auxTransporteAplicable(salario: number, fecha?: FechaLike): number {
  return salario <= TOPE_AUXILIO_SMMLV * smmlvEn(fecha) ? auxilioTransporteEn(fecha) : 0;
}

export interface ProvisionesDesglose {
  prima: number;
  cesantias: number;
  intereses: number;
  vacaciones: number;
  total: number;
}

/**
 * Provisión mensual de prestaciones (lo que el patrón debe ir guardando).
 * Cada componente se redondea antes de sumar para empatar con los valores
 * normativos publicados (al SMMLV + auxilio ⇒ total $426.288).
 *   prima      = (salario+aux) / 12          · 30 días/año, Art. 306 CST mod. Ley 1788/2016
 *   cesantías  = (salario+aux) / 12          · 1 mes/año, Art. 249 CST · Ley 50/1990
 *   intereses  = cesantías del mes × 12 %    · Ley 52/1975 art. 1 (12 % ANUAL sobre el saldo)
 *   vacaciones = salario / 24                · 15 días hábiles/año, Art. 186 CST (solo salario)
 *
 * OJO: los intereses son el 12 % del saldo, no el 1 % del saldo. Al mínimo son
 * $20.000/mes ($240.000/año). Provisionar de menos deja al empleador sin caja el
 * 31 de enero y activa la sanción de la Ley 52/1975 art. 1 num. 3 (una suma
 * adicional igual a los intereses debidos, por una sola vez).
 */
export function provisionesMensuales(salario: number, auxTransporte: number): ProvisionesDesglose {
  return provisionMensual(salario, auxTransporte);
}

/* ──────────────────── Neto y costo real ──────────────────── */

/** Neto empleado = totalDevengado − PILA empleado − otros descuentos. */
export function netoEmpleado(
  totalDevengado: number,
  salario: number,
  diasCotizados = 30,
  otrosDescuentos = 0,
  fecha?: FechaLike,
): number {
  return totalDevengado - pilaEmpleado(salario, diasCotizados, fecha).total - otrosDescuentos;
}

/** Costo real empleado = totalDevengado + PILA empleador (+ provisiones, para dashboard). */
export function costoRealEmpleado(
  totalDevengado: number,
  salario: number,
  diasCotizados = 30,
  provisiones = 0,
  fecha?: FechaLike,
): number {
  return totalDevengado + pilaEmpleador(salario, diasCotizados, { fecha }).total + provisiones;
}

/* ─────────────────────── Nómina del mes ─────────────────────── */

export interface LiquidarMesInput {
  salario: number;
  diasTrabajados: number;
  horasExtraDiurnas: number;
  domingosTrabajados: number;
  otrosDescuentos: number;
  /** Fecha del periodo: define SMMLV, auxilio, aportes, jornada y dominical. */
  fecha?: FechaLike;
}

export interface LiquidarMesResultado {
  sueldoProrrateado: number;
  auxProrrateado: number;
  extras: number;
  dominicales: number;
  devengado: number;
  pilaEmpleado: PilaEmpleadoDesglose;
  pilaEmpleador: PilaEmpleadorDesglose;
  neto: number;
  costoReal: number;
  /** Advertencias del periodo (componentes N/D, normas por verificar). */
  notas: string[];
}

/**
 * Nómina del mes de la pantalla «Liquidar el mes». La hora extra se valora
 * sobre el salario DEL EMPLEADO (hora ordinaria × 1,25, Art. 168 CST); antes la
 * pantalla llamaba `horaExtraDiurna()` sin salario y usaba la hora del SMMLV
 * (contab-nomina-22 c). Sueldo y auxilio se prorratean por días/30.
 */
export function liquidarMes(input: LiquidarMesInput): LiquidarMesResultado {
  const { salario, diasTrabajados, horasExtraDiurnas, domingosTrabajados, otrosDescuentos, fecha } = input;
  const aux = auxTransporteAplicable(salario, fecha);
  const sueldoProrrateado = salario * (diasTrabajados / 30);
  const auxProrrateado = aux * (diasTrabajados / 30);
  const extras = horaExtraDiurna(fecha, salario) * horasExtraDiurnas;
  const dominicales = dominicalDiurnoDia(salario, fecha) * domingosTrabajados;
  const devengado = sueldoProrrateado + auxProrrateado + extras + dominicales;
  const empleado = pilaEmpleado(salario, diasTrabajados, fecha);
  const empleador = pilaEmpleador(salario, diasTrabajados, { fecha });
  const notas: string[] = [];
  if (empleado.motivoIncompleto) notas.push(`${empleado.motivoIncompleto} El neto no lo descuenta.`);
  if (empleador.exoneracionParcial) notas.push(NOTA_VERIFICACION_LEY_2646);
  return {
    sueldoProrrateado,
    auxProrrateado,
    extras,
    dominicales,
    devengado,
    pilaEmpleado: empleado,
    pilaEmpleador: empleador,
    neto: netoEmpleado(devengado, salario, diasTrabajados, otrosDescuentos, fecha),
    // Costo del mes = devengado + PILA patrón; sin provisiones (caja del mes).
    costoReal: costoRealEmpleado(devengado, salario, diasTrabajados, 0, fecha),
    notas,
  };
}

/* ─────────────────────── Liquidación ─────────────────────── */

export type CausaTerminacion =
  | 'renuncia'
  | 'mutuo_acuerdo'
  | 'justa_causa'
  | 'despido_sin_justa_causa';

export interface LiquidacionInput {
  salario: number;
  auxTransporte: number;
  /** Antigüedad total liquidable, en días. */
  diasTotales: number;
  causa: CausaTerminacion;
  /** Base de cesantías sobre la que corren intereses. Por defecto = cesantías del período. */
  cesantiasPendientes?: number;
  /**
   * Días del año en curso sobre los que corren los intereses de cesantías.
   * Por defecto min(diasTotales, 360): los intereses son 12 % ANUAL y nunca
   * superan el 12 % del saldo en un mismo período (Ley 52/1975 art. 1).
   */
  diasIntereses?: number;
  /** Fecha del retiro: fija el SMMLV del tramo de 10 SMMLV del Art. 64 CST. */
  fecha?: FechaLike;
}

export interface LiquidacionResultado {
  cesantias: number;
  interesesCesantias: number;
  primaProporcional: number;
  vacaciones: number;
  indemnizacion: number;
  total: number;
  /** Solo el despido sin justa causa genera indemnización (Art. 64 CST). */
  tieneIndemnizacion: boolean;
}

/**
 * Indemnización por despido sin justa causa, contrato a término indefinido
 * (Art. 64 CST, mod. Ley 789/2002 art. 28), con el último salario y el SMMLV
 * del año del retiro.
 */
function indemnizacionIndefinido(salario: number, diasTotales: number, fecha?: FechaLike): number {
  const bajo = salario < 10 * smmlvEn(fecha);
  const dias = (bajo ? 30 : 20) + (bajo ? 20 : 15) * (Math.max(0, diasTotales - 360) / 360);
  return (salario / 30) * dias;
}

/**
 * Liquidación por antigüedad total (ver defecto (a) de la cabecera).
 *   Cesantías          = (salario+aux) × díasTotales / 360      · Art. 249 CST · Ley 50/1990
 *   Intereses cesantías= cesantíasPendientes × 12 % × días/360  · Ley 52/1975 art. 1
 *   Prima proporcional = (salario+aux) × díasTotales / 360      · Art. 306 CST mod. Ley 1788/2016
 *   Vacaciones         = salario × díasTotales / 720            · Art. 186 CST (15 días hábiles/año)
 *
 * La prima de servicios equivale a TREINTA (30) días de salario por año,
 * reconocidos en dos pagos de 15 días. Los 15 días del semestre NO son "medio
 * salario al año": la proporcional se liquida con la misma base anual de 30 días
 * que las cesantías, sin factor 0,5.
 *
 * Indemnización por despido sin justa causa en contrato a término indefinido
 * (Art. 64 CST, mod. Ley 789/2002 art. 28), proporcional por fracción:
 *   salario < 10 SMMLV → 30 días por el primer año + 20 días por año adicional
 *   salario ≥ 10 SMMLV → 20 días por el primer año + 15 días por año adicional
 *
 * ASUNCIÓN: salario diario = salario / 30; intereses sobre las cesantías del
 * período cuando no se pasa `cesantiasPendientes`; el contrato es a término
 * indefinido (en término fijo u obra labor la indemnización es el salario del
 * tiempo faltante, que este módulo no calcula).
 */
export function liquidacion(input: LiquidacionInput): LiquidacionResultado {
  const { salario, auxTransporte, diasTotales, causa } = input;
  const base = salario + auxTransporte;

  const cesantias = (base * diasTotales) / 360;
  const baseIntereses = input.cesantiasPendientes ?? cesantias;
  const diasIntereses = input.diasIntereses ?? Math.min(diasTotales, 360);
  const interesesCesantias = baseIntereses * TASA_INTERESES_CESANTIAS * (diasIntereses / 360);
  const primaProporcional = (base * diasTotales) / 360;
  const vacaciones = (salario * diasTotales) / 720;

  const tieneIndemnizacion = causa === 'despido_sin_justa_causa';
  const indemnizacion = tieneIndemnizacion
    ? indemnizacionIndefinido(salario, diasTotales, input.fecha)
    : 0;

  const total = cesantias + interesesCesantias + primaProporcional + vacaciones + indemnizacion;
  return {
    cesantias,
    interesesCesantias,
    primaProporcional,
    vacaciones,
    indemnizacion,
    total,
    tieneIndemnizacion,
  };
}

/* ─────────────── Liquidación de contrato por fechas ─────────────── */

/**
 * Días en año comercial de 360 (meses de 30), con ambos extremos incluidos.
 * El último día de febrero cuenta como día 30.
 */
export function dias360(desde: string, hasta: string): number {
  const partes = (iso: string) => {
    const [y, m, d] = fechaISO(iso).split('-').map(Number);
    const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { y, m, d, fin: d === ultimo };
  };
  const a = partes(desde);
  const b = partes(hasta);
  const dA = Math.min(a.d, 30);
  const dB = b.fin ? 30 : b.d;
  return Math.max(0, (b.y - a.y) * 360 + (b.m - a.m) * 30 + (dB - dA) + 1);
}

/** Suma días a una fecha civil. */
function masDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** El mismo día, tres meses antes (Art. 253 CST). */
function tresMesesAntes(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const ultimo = new Date(Date.UTC(y, m - 3, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 4, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

const mayor = (...fechas: string[]) => fechas.reduce((x, y) => (x > y ? x : y));

export interface TramoSalario {
  /** Primer día en que rigió este salario. */
  desde: string;
  salario: number;
}

export interface LiquidacionContratoInput {
  fechaIngreso: string;
  /** Último día trabajado. */
  fechaRetiro: string;
  /** Salarios mensuales por vigencia. El primero cubre desde el ingreso. */
  salarios: TramoSalario[];
  causa: CausaTerminacion;
  salarioIntegral?: boolean;
  /**
   * Hasta cuándo se consignaron cesantías, se pagaron intereses y prima. Sin
   * dato se supone pagado sólo lo que ya venció antes del retiro: cesantías el
   * 14-feb, intereses el 31-ene, prima el semestre anterior.
   */
  cesantiasConsignadasHasta?: string;
  interesesPagadosHasta?: string;
  primaPagadaHasta?: string;
  /** Días hábiles de vacaciones ya disfrutados o compensados. */
  diasVacacionesDisfrutados?: number;
}

export type ConceptoLiquidacion =
  | 'cesantias'
  | 'intereses_cesantias'
  | 'prima'
  | 'vacaciones'
  | 'indemnizacion';

export interface LineaLiquidacion {
  concepto: ConceptoLiquidacion;
  desde: string;
  hasta: string;
  dias: number;
  /** Año cuyos parámetros se usaron. */
  anio: number;
  /** Base mensual (salario + auxilio cuando aplica); null = N/D. */
  base: number | null;
  /** null = N/D: el año no tiene SMMLV o auxilio expedidos en el registro. */
  valor: number | null;
  norma: string;
}

export interface LiquidacionContratoResultado {
  diasTotales: number;
  lineas: LineaLiquidacion[];
  /** null si alguna línea es N/D. */
  total: number | null;
  notas: string[];
}

/**
 * Liquidación definitiva por fechas. Cada concepto usa el valor que le ordena
 * su norma, también cuando el contrato cruza de un año a otro:
 *
 *   Cesantías   · Ley 50/1990 art. 99: se liquidan a 31 de diciembre de cada
 *                 año, así que cada año calendario usa SU salario y SU auxilio.
 *                 Base (Art. 253 CST): último salario si no varió en los tres
 *                 últimos meses; si varió, el promedio.
 *   Intereses   · Ley 52/1975 art. 1: 12 % anual sobre las cesantías de cada año.
 *   Prima       · Arts. 306 y 307 CST: promedio del semestre, con el auxilio.
 *   Vacaciones  · Art. 189 CST: TODO lo pendiente, también lo causado el año
 *                 anterior, al último salario devengado y sin auxilio.
 *   Indemniz.   · Art. 64 CST: último salario; tramo según 10 SMMLV del año del
 *                 retiro. Sólo contratos a término indefinido.
 *
 * ASUNCIÓN: el promedio del Art. 253 se toma dentro del año que se liquida,
 * porque el corte anual de la Ley 50/1990 ya cerró el año anterior.
 */
export function liquidacionContrato(input: LiquidacionContratoInput): LiquidacionContratoResultado {
  const ingreso = fechaISO(input.fechaIngreso);
  const retiro = fechaISO(input.fechaRetiro);
  if (retiro < ingreso) throw new RangeError('La fecha de retiro es anterior a la de ingreso.');
  if (input.salarios.length === 0) throw new RangeError('Falta el salario del contrato.');

  const tramos = input.salarios
    .map((t) => ({ desde: fechaISO(t.desde), salario: t.salario }))
    .sort((a, b) => (a.desde < b.desde ? -1 : 1));
  if (ingreso < tramos[0].desde) tramos[0].desde = ingreso;
  const vigentes = tramos.filter((t) => t.desde <= retiro);
  const ultimoSalario = vigentes[vigentes.length - 1].salario;

  const anioRetiro = anioDe(retiro);
  const lineas: LineaLiquidacion[] = [];
  const notas: string[] = [];

  /** Salario + auxilio mensual del periodo [a, b], dentro de un año; null = N/D. */
  const basePeriodo = (a: string, b: string, promediar: boolean): number | null => {
    const smmlv = valorParaLiquidar('SMMLV', anioDe(b));
    const auxilio = valorParaLiquidar('AUXILIO_TRANSPORTE', anioDe(b));
    if (smmlv === null || auxilio === null) return null;
    const conAuxilio = (s: number) => s + (s <= TOPE_AUXILIO_SMMLV * smmlv ? auxilio : 0);
    const segmentos = vigentes
      .map((t, i) => {
        const fin = i + 1 < vigentes.length ? masDias(vigentes[i + 1].desde, -1) : b;
        return { desde: mayor(t.desde, a), hasta: fin > b ? b : fin, salario: t.salario };
      })
      .filter((x) => x.desde <= x.hasta);
    const ultimo = segmentos[segmentos.length - 1];
    const varioReciente = ultimo.desde > tresMesesAntes(b);
    if (segmentos.length === 1 || (!promediar && !varioReciente)) return conAuxilio(ultimo.salario);
    let suma = 0;
    let dias = 0;
    for (const x of segmentos) {
      const d = dias360(x.desde, x.hasta);
      suma += conAuxilio(x.salario) * d;
      dias += d;
    }
    return suma / dias;
  };

  if (input.salarioIntegral === true) {
    notas.push('El salario integral ya incluye prima, cesantías e intereses (Art. 132 CST).');
  } else {
    // Lo que ya venció antes del retiro se supone pagado, salvo dato expreso.
    const cierreVencido = (vence: string) =>
      `${retiro > `${anioRetiro}-${vence}` ? anioRetiro - 1 : anioRetiro - 2}-12-31`;
    const inicioSemestre = `${anioRetiro}-${retiro.slice(5) <= '06-30' ? '01' : '07'}-01`;
    const cesantiasHasta = input.cesantiasConsignadasHasta ?? cierreVencido('02-14');
    const interesesHasta = input.interesesPagadosHasta ?? cierreVencido('01-31');
    const primaHasta = input.primaPagadaHasta ?? masDias(inicioSemestre, -1);
    if (!input.cesantiasConsignadasHasta && ingreso <= cesantiasHasta) {
      notas.push(`Se supone que las cesantías ya se consignaron hasta el ${cesantiasHasta}.`);
    }
    if (!input.interesesPagadosHasta && ingreso <= interesesHasta) {
      notas.push(`Se supone que los intereses de cesantías ya se pagaron hasta el ${interesesHasta}.`);
    }
    if (!input.primaPagadaHasta && ingreso <= primaHasta) {
      notas.push(`Se supone que la prima ya se pagó hasta el ${primaHasta}.`);
    }

    /** Agrega la línea del periodo; `factor` convierte la base mensual en valor. */
    const agregar = (
      concepto: ConceptoLiquidacion,
      desde: string,
      hasta: string,
      norma: string,
      factor: (dias: number) => number,
    ) => {
      if (desde > hasta) return;
      const dias = dias360(desde, hasta);
      const base = basePeriodo(desde, hasta, concepto === 'prima');
      const valor = base === null ? null : base * factor(dias);
      lineas.push({ concepto, desde, hasta, dias, anio: anioDe(hasta), base, valor, norma });
    };

    for (let anio = anioDe(ingreso); anio <= anioRetiro; anio++) {
      const inicio = mayor(ingreso, `${anio}-01-01`);
      const fin = anio === anioRetiro ? retiro : `${anio}-12-31`;
      agregar(
        'cesantias', mayor(inicio, masDias(cesantiasHasta, 1)), fin,
        'Arts. 249 y 253 CST · Ley 50/1990 art. 99', (d) => d / 360,
      );
      agregar(
        'intereses_cesantias', mayor(inicio, masDias(interesesHasta, 1)), fin,
        'Ley 52/1975 art. 1', (d) => (d / 360) * TASA_INTERESES_CESANTIAS * (d / 360),
      );
      for (const [ini, cierre] of [
        [`${anio}-01-01`, `${anio}-06-30`],
        [`${anio}-07-01`, `${anio}-12-31`],
      ]) {
        agregar(
          'prima', mayor(ingreso, ini, masDias(primaHasta, 1)), cierre < retiro ? cierre : retiro,
          'Arts. 306 y 307 CST', (d) => d / 360,
        );
      }
    }
  }

  const diasTotales = dias360(ingreso, retiro);
  const smmlvRetiro = valorParaLiquidar('SMMLV', anioRetiro);
  const comun = { desde: ingreso, hasta: retiro, dias: diasTotales, anio: anioRetiro, base: ultimoSalario };
  const diasDescanso = (diasTotales * 15) / 360 - Math.max(0, input.diasVacacionesDisfrutados ?? 0);
  lineas.push({
    ...comun,
    concepto: 'vacaciones',
    valor: (ultimoSalario / 30) * Math.max(0, diasDescanso),
    norma: 'Arts. 186 y 189 CST',
  });
  if (input.causa === 'despido_sin_justa_causa') {
    lineas.push({
      ...comun,
      concepto: 'indemnizacion',
      valor: smmlvRetiro === null ? null : indemnizacionIndefinido(ultimoSalario, diasTotales, retiro),
      norma: 'Art. 64 CST (término indefinido)',
    });
    notas.push('La indemnización supone contrato a término indefinido.');
  }

  if (smmlvRetiro !== null && ultimoSalario < smmlvRetiro) {
    notas.push(`El último salario es inferior al mínimo de ${anioRetiro}: actualícelo antes de liquidar.`);
  }
  const incompleta = lineas.some((l) => l.valor === null);
  if (incompleta) {
    notas.push('Hay periodos N/D: su año no tiene salario mínimo o auxilio registrados.');
  }
  // La retención depende de topes en UVT: sin UVT expedida no se puede calcular.
  notas.push(
    valorParaLiquidar('UVT', anioRetiro) === null
      ? `No incluye retención en la fuente: es N/D porque la UVT de ${anioRetiro} no se ha expedido.`
      : 'No incluye retención en la fuente.',
  );

  return {
    diasTotales,
    lineas,
    total: incompleta ? null : lineas.reduce((s, l) => s + (l.valor ?? 0), 0),
    notas,
  };
}

/**
 * Pago de vacaciones DISFRUTADAS: salario ordinario del día en que empiezan
 * (Art. 192 CST), aunque el descanso termine en el año siguiente. Sin auxilio.
 */
export function pagoVacaciones(salarioAlIniciar: number, diasCalendario: number): number {
  return (salarioAlIniciar / 30) * Math.max(0, diasCalendario);
}
