/**
 * Mis Empleados — textos y cifras que dependen del AÑO del periodo.
 *
 * Los textos de `dict.*.pyme.empleados` describen la regla de 2026 (exoneración
 * por debajo de 10 SMMLV). Desde 2027 la Ley 2646 de 2026 cambia el umbral a 3
 * SMMLV: aquí están las variantes es/en y la proyección del costo del equipo.
 */
import { parametroAnual, valorParaLiquidar } from '@/lib/normativa/parametros-anuales';
import {
  costoEmpleado,
  salarioIntegralMinimo,
  type ArlClase,
} from '@/lib/payroll/prestaciones';
import { ANIO_LEY_2646, TOPE_AUXILIO_SMMLV, reglaExoneracion114_1 } from '@/lib/payroll/normativa-laboral';

export type Idioma = 'es' | 'en';

const TEXTOS = {
  es: {
    estadoParcial:
      'Exoneración parcial Art. 114-1: gana más de 3 SMMLV, así que paga salud 15 %, ICBF 5 % y SENA 3 % sólo sobre lo que pasa de ese tope.',
    estadoSinAhorro:
      'Condición del empleador sin declarar: se liquida SIN exoneración. Con este salario, declararla no reduce el aporte.',
    saludND: 'Total N/D: falta la tarifa de salud para esta base.',
    titulo: 'Cifras legales por año',
    elegirAnio: 'Año que quiere ver',
    smmlv: 'Salario mínimo',
    auxilio: 'Auxilio de transporte',
    auxilioAyuda: 'para quien gane hasta {tope}',
    tope114: 'Tope de exoneración 114-1',
    integral: 'Salario integral mínimo',
    equipo: 'Su equipo costaría al mes',
    equipoAyuda:
      'Con los salarios registrados, subidos al mínimo legal del año cuando están por debajo. Sin auxilio de transporte.',
    proximos: 'Cambios que vienen',
    disclaimer:
      'Valores estimados con los factores legales de {anio} (Ley 100/1993, CST, Decreto 1772/1994, Art. 114-1 E.T.) — no incluyen auxilio de transporte, horas extra ni retenciones. No sustituyen la liquidación de su operador PILA.',
  },
  en: {
    estadoParcial:
      'Partial Art. 114-1 exemption: earns more than 3 minimum wages, so you pay health 15%, ICBF 5% and SENA 3% only on the amount above that cap.',
    estadoSinAhorro:
      'Employer status not declared: computed WITHOUT the exemption. At this salary, declaring it does not lower the contribution.',
    saludND: 'Total N/A: the health rate for this base is missing.',
    titulo: 'Legal figures by year',
    elegirAnio: 'Year to view',
    smmlv: 'Minimum wage',
    auxilio: 'Transport allowance',
    auxilioAyuda: 'for salaries up to {tope}',
    tope114: '114-1 exemption cap',
    integral: 'Minimum integral salary',
    equipo: 'Your team would cost per month',
    equipoAyuda:
      'Using the registered salaries, raised to the legal minimum of the year when they are below it. Excludes the transport allowance.',
    proximos: 'Upcoming changes',
    disclaimer:
      'Estimates based on the {anio} legal rates (Law 100/1993, Labor Code, Decree 1772/1994, Art. 114-1 Tax Code) — they exclude the transport allowance, overtime and withholdings. They do not replace the settlement by your PILA operator.',
  },
} as const;

const DESDE_2027 = {
  es: {
    employerHelp:
      'Desde 2027 la exoneración de salud, SENA e ICBF cubre a los trabajadores que ganen hasta 3 SMMLV; por encima se paga salud 15 %, ICBF 5 % y SENA 3 % sólo sobre el exceso (Ley 2646 de 2026). Aplica a sociedades y personas jurídicas declarantes de renta y a personas naturales con dos a cinco trabajadores. Mientras no la declare, se liquida sin exoneración.',
    employerYes: 'Sí — sociedad/PJ declarante de renta o persona natural con 2 a 5 trabajadores',
  },
  en: {
    employerHelp:
      'From 2027 the health, SENA and ICBF exemption covers workers earning up to 3 minimum wages; above that you pay health 15%, ICBF 5% and SENA 3% only on the excess (Law 2646 of 2026). It applies to companies and legal entities that file income tax and to individual employers with two to five workers. Until you declare it, costs are computed without the exemption.',
    employerYes: 'Yes — company/legal entity filing income tax, or individual employer with 2 to 5 workers',
  },
} as const;

export function textosNorma(idioma: Idioma) {
  return TEXTOS[idioma];
}

/** Sustituye en los textos del diccionario los que cambian en el año dado. */
export function conTextosDelAnio<T extends { employerHelp: string; employerYes: string }>(
  textos: T,
  idioma: Idioma,
  anio: number,
) {
  const { estadoParcial, estadoSinAhorro } = TEXTOS[idioma];
  const base = { ...textos, estadoParcial, estadoSinAhorro };
  return anio >= ANIO_LEY_2646 ? { ...base, ...DESDE_2027[idioma] } : base;
}

export interface CifrasAnio {
  smmlv: number;
  normaSmmlv: string;
  auxilio: number;
  normaAuxilio: string;
  topeAuxilio: number;
  topeExoneracion: number;
  smmlvExoneracion: number;
  normaExoneracion: string;
  integralMinimo: number;
}

/** Cifras del año, o null si su salario mínimo o auxilio no se han expedido. */
export function cifrasDelAnio(anio: number): CifrasAnio | null {
  const smmlv = valorParaLiquidar('SMMLV', anio);
  const auxilio = valorParaLiquidar('AUXILIO_TRANSPORTE', anio);
  if (smmlv === null || auxilio === null) return null;
  const regla = reglaExoneracion114_1(`${anio}-01-01`);
  return {
    smmlv,
    normaSmmlv: parametroAnual('SMMLV', anio)?.norma ?? '',
    auxilio,
    normaAuxilio: parametroAnual('AUXILIO_TRANSPORTE', anio)?.norma ?? '',
    topeAuxilio: TOPE_AUXILIO_SMMLV * smmlv,
    topeExoneracion: regla.umbralSmmlv * smmlv,
    smmlvExoneracion: regla.umbralSmmlv,
    normaExoneracion: regla.norma,
    integralMinimo: salarioIntegralMinimo(`${anio}-01-01`),
  };
}

export interface PersonaParaProyectar {
  tipo: 'empleado' | 'dueno';
  salarioCop: number;
  salarioIntegral?: boolean | null;
  arlClase: number | null;
}

/** Costo mensual del equipo en el año dado; null si no hay empleados o cifras. */
export function costoEquipoEnAnio(
  personas: PersonaParaProyectar[],
  anio: number,
  empleadorBeneficiario114_1: boolean | null,
): number | null {
  const cifras = cifrasDelAnio(anio);
  const empleados = personas.filter((p) => p.tipo === 'empleado');
  if (!cifras || empleados.length === 0) return null;
  return empleados.reduce((suma, p) => {
    const salarioIntegral = p.salarioIntegral === true;
    const minimo = salarioIntegral ? cifras.integralMinimo : cifras.smmlv;
    return (
      suma +
      costoEmpleado(Math.max(p.salarioCop, minimo), (p.arlClase ?? 1) as ArlClase, {
        empleadorBeneficiario114_1,
        salarioIntegral,
        fecha: `${anio}-01-01`,
      }).totalMensualCop
    );
  }, 0);
}
