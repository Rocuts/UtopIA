/**
 * CALENDARIO NACIONAL 2027 (declaraciones del año gravable 2026).
 *
 * Fechas calculadas por `./generador-decreto-2229.ts`; ninguna está confrontada
 * con la tabla oficial (`verified: false`). Al 27-dic-2026 no se encontró el
 * calendario anual 2027 de la DIAN, sólo su página de vencimientos de enero:
 * https://www.dian.gov.co/Paginas/Vencimientos-tributarios-enero-2027.aspx
 *
 * Contraste (búsqueda web del 27-dic-2026, fuentes secundarias):
 *   - Enero, dígitos 1 a 0 = 13, 14, 15, 18, 19, 20, 21, 22, 25 y 26: DIAN,
 *     canaltrece.com.co, siemprealdia.co.
 *   - Renta GC 9–22 feb y 9–23 abr: siemprealdia.co y otras. goyenlegal.com da
 *     abril hasta el 22: no descuenta el Día Cívico del 16-abr (Decreto 500 de
 *     2024), que la DIAN sí descontó en 2026.
 *   - Renta PJ 12–25 may y 13–27 jul: siemprealdia.co y goyenlegal.com. Julio
 *     descuenta el festivo del 12-jul (Ley 2578 de 2026, demandada ante la
 *     Corte Constitucional): si la ley cayera, julio terminaría el 26.
 *   - Renta PN 10 ago–26 oct: publimetro.co y butterword.com, entre otras.
 *   - SIMPLE anual 15–22 abr: siemprealdia.co y actualicese.com. IVA anual del
 *     SIMPLE 15–19 feb: una sola fuente (siemprealdia.co).
 *   - Precios de transferencia 9–22 sep y país por país 15 dic: una fuente cada una.
 *   - Exógena GC desde el 26-abr y PJ/PN desde el 14-may: siemprealdia.co y
 *     gerencie.com (GC). ayudatributaria.co da el 23-abr para el dígito 1.
 *
 * IMPUESTO AL PATRIMONIO: no se emite. La Ley 2646 de 2026 (sancionada el
 * 24-dic-2026) lo deroga desde 2027 según El Colombiano, estatuto.co y otras
 * fuentes coincidentes; no se tuvo acceso al texto oficial.
 */

import { generarCalendarioNacional } from './generador-decreto-2229';
import { ETIQUETA_ESTADO_FECHA, type NationalDeadline } from './types';

/** Enero de 2027 ya fue publicado por la DIAN y coincide con el cálculo. */
function marcarEnero(d: NationalDeadline): NationalDeadline {
  if (!d.dueDate.startsWith('2027-01') || d.estado !== 'calculado_decreto_2229') return d;
  return {
    ...d,
    estado: 'coincide_publicacion_dian',
    notes: d.notes!.replace(
      ETIQUETA_ESTADO_FECHA.calculado_decreto_2229,
      ETIQUETA_ESTADO_FECHA.coincide_publicacion_dian,
    ),
  };
}

/** Obligaciones no tributarias con plazo único fijado por la ley. */
const NO_TRIBUTARIAS: ReadonlyArray<Pick<NationalDeadline, 'obligation' | 'period' | 'dueDate' | 'legalBasis' | 'notes'>> = [
  {
    obligation: 'Laboral — Pago de intereses a las cesantías al trabajador',
    period: 'Año 2026',
    dueDate: '2027-01-31',
    legalBasis: 'Ley 52 de 1975, art. 1; Decreto 116 de 1976',
    notes: 'Sólo empleadores. El 31-ene-2027 es domingo: páguelos a más tardar el viernes 29 de enero.',
  },
  {
    obligation: 'Laboral — Consignación de cesantías en el fondo',
    period: 'Año 2026',
    dueDate: '2027-02-14',
    legalBasis: 'Ley 50 de 1990, art. 99',
    notes:
      'Sólo empleadores. El 14-feb-2027 es domingo y las fuentes discrepan sobre si el plazo corre ' +
      'al lunes 15: consigne a más tardar el viernes 12 de febrero.',
  },
  {
    obligation: 'Mercantil — Renovación de la matrícula mercantil',
    period: 'Año 2027',
    dueDate: '2027-03-31',
    legalBasis: 'Art. 33 del Código de Comercio',
    notes: 'Comerciantes y establecimientos de comercio: dentro de los tres primeros meses del año.',
  },
];

export const NACIONAL_2027: NationalDeadline[] = [
  ...generarCalendarioNacional(2027).map(marcarEnero),
  ...NO_TRIBUTARIAS.flatMap((o) =>
    Array.from({ length: 10 }, (_, nitDigit): NationalDeadline => ({
      ...o,
      nitDigit,
      notes: `${ETIQUETA_ESTADO_FECHA.plazo_legal} ${o.notes}`,
      estado: 'plazo_legal',
      verified: false,
    })),
  ),
];

/** Lo que este calendario NO trae, para que la ausencia no se lea como «no obligado». */
export const OBLIGACIONES_NACIONALES_NO_CUBIERTAS_2027: readonly string[] = [
  'Impuesto al patrimonio: no se emite para 2027 porque la Ley 2646 de 2026 lo habría derogado desde ese año (fuentes secundarias coincidentes; texto oficial no consultado)',
  'Impuesto de normalización tributaria y demás tributos nuevos o modificados por la Ley 2646 de 2026: sin texto oficial consultado',
  'Gravamen a los movimientos financieros — GMF: declaración semanal de los agentes retenedores, vence el segundo día hábil de la semana siguiente (art. 1.6.1.13.2.39)',
  'Declaración de ingresos y patrimonio (entidades no contribuyentes obligadas a presentarla)',
  'Impuesto nacional a la gasolina y al ACPM (art. 1.6.1.13.2.37)',
  'Impuesto nacional al carbono (art. 1.6.1.13.2.38)',
  'Impuesto nacional sobre productos plásticos de un solo uso (art. 1.6.1.13.2.54)',
  'Impuestos a bebidas ultraprocesadas azucaradas y productos comestibles ultraprocesados (art. 1.6.1.13.2.55)',
  'Presencia económica significativa — declaración anual y recaudo bimestral (art. 1.6.1.13.2.14)',
  'Actualización del Régimen Tributario Especial (art. 1.6.1.13.2.25)',
  'Seguridad social — PILA: mensual, por día hábil según los DOS últimos dígitos del documento del aportante',
  'Informes a la Superintendencia de Sociedades con corte a 31-dic-2026: no se encontró la circular de plazos 2027 y las fechas publicadas por terceros discrepan',
  'Plazos exactos por los DOS últimos dígitos (renta y activos en el exterior de personas naturales, exógena PJ/PN): aquí se publica la fecha más temprana del último dígito',
];
