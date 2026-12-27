// ---------------------------------------------------------------------------
// Parámetros normativos por año — FUENTE ÚNICA de UVT, SMMLV y auxilio de
// transporte. Módulo puro (sin 'server-only'): lo usan servidor y cliente.
//
// Reglas:
//   1. Un valor por año. Nunca se reemplaza un año por otro: el año que falta
//      es N/D, no "el último conocido".
//   2. `estado: 'proyecto'` = la cifra se conoce por un proyecto de norma. Se
//      puede MOSTRAR rotulada como proyecto; nunca se usa para liquidar.
//   3. `verificacion: 'secundaria'` = norma expedida cuya cifra se confirmó en
//      varias fuentes secundarias coincidentes, no en el texto oficial.
//
// Actualización anual: cambiar aquí `estado`, `norma` y `verificacion` cuando
// se expida la norma. Mientras no se redespliegue, el operador puede activar la
// UVT oficial con UTOPIA_UVT_OFICIAL (ver `uvtOficialDesdeEntorno`).
// ---------------------------------------------------------------------------

export type ClaveParametroAnual = 'UVT' | 'SMMLV' | 'AUXILIO_TRANSPORTE';
export type EstadoParametro = 'expedido' | 'proyecto';
export type VerificacionParametro = 'primaria' | 'secundaria' | 'operador';

export interface ParametroAnual {
  clave: ClaveParametroAnual;
  anio: number;
  /** Pesos colombianos enteros. */
  valorCop: number;
  estado: EstadoParametro;
  verificacion: VerificacionParametro;
  norma: string;
  fuente: string;
}

type Fila = Omit<ParametroAnual, 'clave' | 'anio'>;

const oficial = (valorCop: number, norma: string, fuente: string): Fila => ({
  valorCop,
  estado: 'expedido',
  verificacion: 'primaria',
  norma,
  fuente,
});

const FUENTE_UVT = 'https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0238_2025.htm';
const HISTORICO_UVT = 'Resolución anual de la DIAN (Art. 868 E.T.)';

const PARAMETROS: Readonly<Record<ClaveParametroAnual, Readonly<Record<number, Fila>>>> = {
  UVT: {
    2020: oficial(35_607, HISTORICO_UVT, 'https://www.dian.gov.co'),
    2021: oficial(36_308, HISTORICO_UVT, 'https://www.dian.gov.co'),
    2022: oficial(38_004, HISTORICO_UVT, 'https://www.dian.gov.co'),
    2023: oficial(42_412, HISTORICO_UVT, 'https://www.dian.gov.co'),
    2024: oficial(47_065, HISTORICO_UVT, 'https://www.dian.gov.co'),
    2025: oficial(49_799, 'Resolución DIAN 000193 del 04-dic-2024', 'https://www.dian.gov.co'),
    2026: oficial(52_374, 'Resolución DIAN 000238 del 15-dic-2025', FUENTE_UVT),
    2027: {
      valorCop: 55_673,
      estado: 'proyecto',
      verificacion: 'secundaria',
      norma: 'Proyecto de resolución DIAN del 25-nov-2026 (sin número definitivo)',
      fuente:
        'https://www.dian.gov.co/normatividad/Proyectosnormas/Proyecto-Resolucion-000000-de-25-11-2026.pdf',
    },
  },
  SMMLV: {
    2026: {
      valorCop: 1_750_905,
      estado: 'expedido',
      verificacion: 'primaria',
      norma: 'Decreto 1469 de 2025; ratificado por el Decreto 0159 de 2026',
      fuente: 'https://www.funcionpublica.gov.co/eva/gestornormativo/',
    },
    2027: {
      valorCop: 1_927_746,
      estado: 'expedido',
      verificacion: 'secundaria',
      norma: 'Decreto 1985 de 2026 (rige desde el 01-ene-2027)',
      fuente:
        'https://www.elcolombiano.com/negocios/gobierno-oficializa-decreto-aumento-salario-minimo-auxilio-transporte-JG45250854',
    },
  },
  AUXILIO_TRANSPORTE: {
    2026: {
      valorCop: 249_095,
      estado: 'expedido',
      verificacion: 'primaria',
      norma: 'Decreto 1470 de 2025',
      fuente: 'https://www.funcionpublica.gov.co/eva/gestornormativo/',
    },
    2027: {
      valorCop: 294_254,
      estado: 'expedido',
      verificacion: 'secundaria',
      norma: 'Decreto 1986 de 2026 (rige desde el 01-ene-2027)',
      fuente:
        'https://www.elcolombiano.com/negocios/gobierno-oficializa-decreto-aumento-salario-minimo-auxilio-transporte-JG45250854',
    },
  },
};

/**
 * UVT oficial declarada por el operador, para activar la cifra el día en que la
 * DIAN expide la resolución sin esperar un despliegue.
 * Formato: `AAAA=VALOR|norma`, varias separadas por `;`.
 *   UTOPIA_UVT_OFICIAL="2027=55673|Resolución DIAN 000xxx del dd-dic-2026"
 * Una entrada mal formada o sin norma se ignora. Sólo completa años sin norma
 * expedida: nunca reemplaza un valor oficial del registro. En el navegador la
 * variable no existe y el año sigue como proyecto.
 */
function uvtOficialDesdeEntorno(anio: number): Fila | null {
  const crudo = typeof process !== 'undefined' ? process.env?.UTOPIA_UVT_OFICIAL : undefined;
  if (!crudo) return null;
  for (const entrada of crudo.split(';')) {
    const m = /^\s*(\d{4})\s*=\s*(\d{5,6})\s*\|\s*(\S.*?)\s*$/.exec(entrada);
    if (m && Number(m[1]) === anio) {
      return {
        valorCop: Number(m[2]),
        estado: 'expedido',
        verificacion: 'operador',
        norma: m[3],
        fuente: 'Declarada por el operador (UTOPIA_UVT_OFICIAL)',
      };
    }
  }
  return null;
}

/** Ficha del parámetro (incluye proyectos) o `null` si el año no está tabulado. */
export function parametroAnual(clave: ClaveParametroAnual, anio: number): ParametroAnual | null {
  const tabulado: Fila | undefined = Object.hasOwn(PARAMETROS[clave], anio)
    ? PARAMETROS[clave][anio]
    : undefined;
  const fila =
    clave === 'UVT' && tabulado?.estado !== 'expedido'
      ? (uvtOficialDesdeEntorno(anio) ?? tabulado)
      : tabulado;
  return fila ? { clave, anio, ...fila } : null;
}

/** Valor utilizable para liquidar: sólo normas expedidas. `null` = N/D. */
export function valorParaLiquidar(clave: ClaveParametroAnual, anio: number): number | null {
  const p = parametroAnual(clave, anio);
  return p?.estado === 'expedido' ? p.valorCop : null;
}

/** Como `valorParaLiquidar`, pero lanza con un motivo legible. */
export function exigirParametro(clave: ClaveParametroAnual, anio: number): number {
  const p = parametroAnual(clave, anio);
  if (p?.estado === 'expedido') return p.valorCop;
  throw new RangeError(
    p
      ? `${clave} ${anio}: sólo existe un proyecto de norma (${p.norma}). No se usa para liquidar.`
      : `${clave} oficial no configurada para ${anio}. No se permite usar otro año.`,
  );
}

/** Años tabulados para un parámetro, en orden ascendente. */
export function aniosTabulados(clave: ClaveParametroAnual): number[] {
  return Object.keys(PARAMETROS[clave]).map(Number).sort((a, b) => a - b);
}
