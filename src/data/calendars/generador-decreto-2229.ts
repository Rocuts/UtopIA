/**
 * GENERADOR DEL CALENDARIO NACIONAL — Decreto 2229 de 2023 (módulo puro).
 *
 * El decreto sustituyó la Sección 2 del Capítulo 13 del Título 1 de la Parte 6
 * del Libro 1 del DUR 1625 de 2016 y fijó los plazos por DÍA HÁBIL del mes
 * «para 2024 y en adelante para cada año subsiguiente». Texto usado:
 * `src/data/tax_docs/decreto_2229_2023.md`. Los días no hábiles salen de
 * `./festivos.ts`.
 *
 * `generarCalendarioNacional(anio)` devuelve lo que vence en `anio` (incluido
 * enero, que cierra los períodos del año anterior) y lo que vence en enero de
 * `anio + 1` por los períodos de `anio`.
 *
 * Contraste con 2026: `__tests__/generador-decreto-2229.test.ts` compara cada
 * fecha con `nacional-2026.ts`. Única diferencia: la exógena de grandes
 * contribuyentes, dígito 3 (ver `exogenaGrandesContribuyentes`).
 *
 * Decreto 1226 de 2026: dio plazos especiales y transitorios a personas
 * naturales domiciliadas en nueve seccionales afectadas por el sismo del
 * 10-ago-2026 (renta de NIT 01 a 26, del 27-oct al 13-nov-2026, y retención de
 * julio). No cambia la regla general ni alcanza a 2027, así que no se modela.
 *
 * Lo que sale de aquí es CALCULADO: siempre `verified: false`.
 */

import { esDiaHabilDian, nesimoDiaHabilDian, tieneCoberturaPlazosDian } from './festivos';
import { digitToBusinessDay, fechaMasTempranaPorUltimoDigito } from './reglas-nit';
import {
  ETIQUETA_ESTADO_FECHA,
  type CalendarTaxpayerType,
  type EstadoFecha,
  type NationalDeadline,
} from './types';

const DIGITOS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
] as const;

const BIMESTRES = ['Ene-Feb', 'Mar-Abr', 'May-Jun', 'Jul-Ago', 'Sep-Oct', 'Nov-Dic'] as const;

/** Último año en que se causó el impuesto al patrimonio (ver README). */
const ULTIMO_ANIO_PATRIMONIO = 2026;

interface Obligacion {
  obligation: string;
  period: string;
  legalBasis: string;
  notes: string;
  estado?: EstadoFecha;
  taxpayerTypes?: CalendarTaxpayerType[];
}

function filas(o: Obligacion, fecha: (digito: number) => string): NationalDeadline[] {
  const { estado = 'calculado_decreto_2229', notes, ...resto } = o;
  return DIGITOS.map((nitDigit) => ({
    ...resto,
    nitDigit,
    dueDate: fecha(nitDigit),
    notes: `${ETIQUETA_ESTADO_FECHA[estado]} ${notes}`,
    estado,
    verified: false,
  }));
}

// ── Reglas de plazo ────────────────────────────────────

/** Regla general: 7º a 16º día hábil según el último dígito. */
const general = (anio: number, mes: number) => (digito: number) =>
  nesimoDiaHabilDian(anio, mes, digitToBusinessDay(digito));

/** SIMPLE anual (art. .50) e IVA anual (art. .51): 11º a 15º día hábil por pares. */
const porPares = (anio: number, mes: number) => (digito: number) =>
  nesimoDiaHabilDian(anio, mes, 11 + Math.floor(((digito === 0 ? 10 : digito) - 1) / 2));

const unico = (anio: number, mes: number, diaHabil: number) => () =>
  nesimoDiaHabilDian(anio, mes, diaHabil);

/** Posición 1–100 de los dos últimos dígitos: `00` es el último grupo. */
function posicion(dosDigitos: number): number {
  if (!Number.isInteger(dosDigitos) || dosDigitos < 0 || dosDigitos > 99) {
    throw new Error(`Dos últimos dígitos inválidos: ${dosDigitos}`);
  }
  return dosDigitos === 0 ? 100 : dosDigitos;
}

/**
 * Renta y activos en el exterior de personas naturales (arts. .15 y .26): 50
 * parejas. 01-02 → 7º hábil de agosto … 25-26 → 19º; 27-28 → 1º de septiembre …
 * 65-66 → 20º; 67-68 → 1º de octubre … 99-00 → 17º.
 */
export function fechaRentaPersonaNatural(anio: number, dosDigitos: number): string {
  const pareja = Math.ceil(posicion(dosDigitos) / 2); // 1..50
  if (pareja <= 13) return nesimoDiaHabilDian(anio, 8, pareja + 6);
  if (pareja <= 33) return nesimoDiaHabilDian(anio, 9, pareja - 13);
  return nesimoDiaHabilDian(anio, 10, pareja - 33);
}

/**
 * Exógena de personas jurídicas y naturales: 20 grupos de cinco. 01-05 → 9º día
 * hábil de mayo … 51-55 → 19º; 56-60 → 1º de junio … 96-00 → 9º. Regla inferida
 * de la tabla de 2026 (Res. Única DIAN 000227 de 2025, Título 3), no leída del
 * articulado; dos calendarios publicados para 2027 dan el mismo 14-may inicial.
 */
export function fechaExogenaPersonas(anio: number, dosDigitos: number): string {
  const grupo = Math.ceil(posicion(dosDigitos) / 5); // 1..20
  return grupo <= 11
    ? nesimoDiaHabilDian(anio, 5, grupo + 8)
    : nesimoDiaHabilDian(anio, 6, grupo - 11);
}

/**
 * Exógena de grandes contribuyentes: dígitos 1 y 2 → 17º y 18º día hábil de
 * abril; 3 a 0 → 1º a 8º de mayo. Para el dígito 3 de 2026 la regla da el 4-may;
 * `nacional-2026.ts` publica a propósito el 30-abr porque las fuentes discrepan
 * y la fecha temprana nunca sanciona.
 */
export function fechaExogenaGrandesContribuyentes(anio: number, digito: number): string {
  const orden = digitToBusinessDay(digito) - 6; // 1..10
  return orden <= 2 ? nesimoDiaHabilDian(anio, 4, 16 + orden) : nesimoDiaHabilDian(anio, 5, orden - 2);
}

// ── GMF ────────────────────────────────────────────────

export interface PeriodoGmf {
  /** Sábado en que empieza la semana. */
  desde: string;
  /** Viernes en que termina. */
  hasta: string;
  dueDate: string;
}

/**
 * Gravamen a los movimientos financieros (art. 1.6.1.13.2.39): declaración
 * semanal (sábado a viernes) que vence el segundo día hábil de la semana
 * siguiente. La primera semana empieza el primer sábado de enero. No entra al
 * calendario por NIT: sólo obliga a los agentes retenedores del GMF y sus 52
 * filas taparían los demás vencimientos.
 */
export function vencimientosGmf(anio: number): PeriodoGmf[] {
  const dia = (iso: string, n: number) =>
    new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const primerSabado = (a: number) =>
    dia(`${a}-01-01`, (6 - new Date(Date.UTC(a, 0, 1)).getUTCDay() + 7) % 7);

  const periodos: PeriodoGmf[] = [];
  const fin = primerSabado(anio + 1);
  for (let desde = primerSabado(anio); desde < fin; desde = dia(desde, 7)) {
    // La semana siguiente empieza el sábado; sus días hábiles van desde el lunes.
    periodos.push({ desde, hasta: dia(desde, 6), dueDate: segundoHabilDesde(dia(desde, 9)) });
  }
  return periodos;
}

function segundoHabilDesde(lunes: string): string {
  let cuenta = 0;
  for (let n = 0; n < 5; n++) {
    const fecha = new Date(Date.parse(`${lunes}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
    if (esHabilConCobertura(fecha) && ++cuenta === 2) return fecha;
  }
  throw new Error(`La semana del ${lunes} no tiene dos días hábiles`);
}

function esHabilConCobertura(fecha: string): boolean {
  if (!tieneCoberturaPlazosDian(Number(fecha.slice(0, 4)), Number(fecha.slice(5, 7)))) {
    throw new Error(`Sin calendario de festivos verificado para ${fecha.slice(0, 7)}`);
  }
  return esDiaHabilDian(fecha);
}

// ── Calendario completo ────────────────────────────────

const DUR = (articulo: string) => `art. 1.6.1.13.2.${articulo} DUR 1625/2016 (Decreto 2229 de 2023)`;
const GC: CalendarTaxpayerType[] = ['gran_contribuyente'];
const PJ: CalendarTaxpayerType[] = ['persona_juridica'];
const PN: CalendarTaxpayerType[] = ['persona_natural'];

const NOTA_SIMPLE = 'Sólo para inscritos en el Régimen Simple de Tributación (Arts. 903 a 916 E.T.).';
const NOTA_PT =
  'Obligados al régimen de precios de transferencia con operaciones con vinculados del ' +
  'exterior o con jurisdicciones no cooperantes (Arts. 260-1 y ss. E.T.).';
const NOTA_DOS_DIGITOS =
  'El plazo lo fijan los DOS últimos dígitos del NIT (sin DV). Se publica la fecha más temprana ' +
  'compatible con este último dígito; confirme la suya en la tabla oficial.';

/** Períodos bimestrales que vencen en `anio`, más el que vence en enero siguiente. */
function bimestres(anio: number, mesesDePago: readonly [number, number, number, number, number]) {
  return [
    { period: `Nov-Dic ${anio - 1}`, bimestre: 6, anioPago: anio, mes: 1 },
    ...mesesDePago.map((mes, i) => ({
      period: `${BIMESTRES[i]} ${anio}`, bimestre: i + 1, anioPago: anio, mes,
    })),
    { period: `Nov-Dic ${anio}`, bimestre: 6, anioPago: anio + 1, mes: 1 },
  ];
}

/** Calendario nacional calculado de `anio`. Lanza si faltan festivos revisados. */
export function generarCalendarioNacional(anio: number): NationalDeadline[] {
  const ag = `Año gravable ${anio - 1}`;
  const mesesIva = [3, 5, 7, 9, 11] as const;
  const umbralExterior =
    `Sólo si el valor patrimonial de los activos en el exterior a 1-ene-${anio} supera 2.000 UVT (par. 1).`;
  const exterior = {
    period: ag,
    legalBasis: `Art. 607 E.T.; ${DUR('26')}`,
  };

  return [
    // ─── Renta ───
    ...([
      [2, 'Renta Grandes Contribuyentes — Cuota 1 (Anticipo)', 'Anticipo; se declara en abril.'],
      [4, 'Renta Grandes Contribuyentes — Decl + Cuota 2', 'Declaración y pago de la segunda cuota.'],
      [6, 'Renta Grandes Contribuyentes — Cuota 3', 'Pago de la tercera cuota.'],
    ] as const).flatMap(([mes, obligation, notes]) =>
      filas({ obligation, period: ag, legalBasis: `Art. 591 E.T.; ${DUR('11')}`, notes, taxpayerTypes: GC }, general(anio, mes)),
    ),
    ...([
      [5, 'Declaración Renta — Personas Jurídicas (Decl + Cuota 1)', 'Declaración y pago de la primera cuota.'],
      [7, 'Renta Personas Jurídicas — Cuota 2', 'Pago de la segunda cuota.'],
    ] as const).flatMap(([mes, obligation, notes]) =>
      filas({ obligation, period: ag, legalBasis: `Arts. 591-592 E.T.; ${DUR('12')}`, notes, taxpayerTypes: PJ }, general(anio, mes)),
    ),
    ...filas(
      { obligation: 'Declaración Renta — Personas Naturales', period: ag, legalBasis: `Art. 592 E.T.; ${DUR('15')}`, notes: NOTA_DOS_DIGITOS, taxpayerTypes: PN },
      (d) => fechaMasTempranaPorUltimoDigito(d, (dd) => fechaRentaPersonaNatural(anio, dd)),
    ),

    // ─── Retención en la fuente: diciembre anterior → enero … diciembre → enero siguiente ───
    ...Array.from({ length: 13 }, (_, i) => {
      const period = i === 0 ? `Diciembre ${anio - 1}` : `${MESES[i - 1]} ${anio}`;
      const [anioPago, mes] = i === 12 ? [anio + 1, 1] : [anio, i + 1];
      return filas(
        { obligation: 'Retención en la Fuente — Mensual', period, legalBasis: `Art. 382 E.T.; ${DUR('33')}`, notes: 'Del 7º al 16º día hábil del mes siguiente al período.' },
        general(anioPago, mes),
      );
    }).flat(),

    // ─── IVA ───
    ...bimestres(anio, mesesIva).flatMap(({ period, bimestre, anioPago, mes }) =>
      filas(
        { obligation: 'IVA — Bimestral', period: `Bimestre ${bimestre} (${period})`, legalBasis: `Arts. 600-601 E.T.; ${DUR('30')}`, notes: 'Responsables con ingresos brutos del año anterior iguales o superiores a 92.000 UVT, grandes contribuyentes y responsables de los arts. 477 y 481 E.T.' },
        general(anioPago, mes),
      ),
    ),
    ...([
      [3, `Sep-Dic ${anio - 1}`, anio, 1],
      [1, `Ene-Abr ${anio}`, anio, 5],
      [2, `May-Ago ${anio}`, anio, 9],
      [3, `Sep-Dic ${anio}`, anio + 1, 1],
    ] as const).flatMap(([n, period, anioPago, mes]) =>
      filas(
        { obligation: 'IVA — Cuatrimestral', period: `Cuatrimestre ${n} (${period})`, legalBasis: `Art. 600 E.T.; ${DUR('31')}`, notes: 'Responsables con ingresos brutos del año anterior inferiores a 92.000 UVT.' },
        general(anioPago, mes),
      ),
    ),

    // ─── Exógena ───
    ...filas(
      { obligation: 'Información Exógena (Medios Magnéticos) — Grandes Contribuyentes', period: ag, legalBasis: 'Arts. 623-631 E.T.; Res. Única DIAN 000227 de 2025 (Título 3)', notes: 'Por el ÚLTIMO dígito del NIT sin DV.', estado: 'calculado_regla_exogena', taxpayerTypes: GC },
      (d) => fechaExogenaGrandesContribuyentes(anio, d),
    ),
    ...filas(
      { obligation: 'Información Exógena (Medios Magnéticos) — Personas Jurídicas y Naturales', period: ag, legalBasis: 'Arts. 623-631 E.T.; Res. Única DIAN 000227 de 2025 (Título 3)', notes: NOTA_DOS_DIGITOS, estado: 'calculado_regla_exogena', taxpayerTypes: [...PJ, ...PN] },
      (d) => fechaMasTempranaPorUltimoDigito(d, (dd) => fechaExogenaPersonas(anio, dd)),
    ),

    // ─── Activos en el exterior ───
    ...filas({ ...exterior, obligation: 'Declaración Anual de Activos en el Exterior — Grandes Contribuyentes', notes: umbralExterior, taxpayerTypes: GC }, general(anio, 4)),
    ...filas({ ...exterior, obligation: 'Declaración Anual de Activos en el Exterior — Personas Jurídicas', notes: umbralExterior, taxpayerTypes: PJ }, general(anio, 5)),
    ...filas(
      { ...exterior, obligation: 'Declaración Anual de Activos en el Exterior — Personas Naturales', notes: `${NOTA_DOS_DIGITOS} ${umbralExterior}`, taxpayerTypes: PN },
      (d) => fechaMasTempranaPorUltimoDigito(d, (dd) => fechaRentaPersonaNatural(anio, dd)),
    ),

    // ─── Régimen SIMPLE ───
    ...filas(
      { obligation: 'Régimen SIMPLE — Declaración Anual Consolidada', period: ag, legalBasis: `Arts. 903-916 E.T.; ${DUR('50')}`, notes: `Por pares de último dígito, 11º a 15º día hábil de abril. ${NOTA_SIMPLE}` },
      porPares(anio, 4),
    ),
    ...filas(
      { obligation: 'Régimen SIMPLE — Declaración de IVA Anual Consolidada', period: ag, legalBasis: `Art. 915 E.T.; ${DUR('51')}`, notes: `Responsables de IVA. Por pares de último dígito, 11º a 15º día hábil de febrero. ${NOTA_SIMPLE}` },
      porPares(anio, 2),
    ),
    ...bimestres(anio, [5, 6, 7, 9, 11]).flatMap(({ period, anioPago, mes }) =>
      filas(
        { obligation: 'Régimen SIMPLE — Anticipo Bimestral (recibo electrónico)', period, legalBasis: `Art. 910 E.T.; ${DUR('52')}`, notes: `Obligatorio aunque no haya saldo a pagar. Ene-Feb vence en mayo y Mar-Abr en junio. ${NOTA_SIMPLE}` },
        general(anioPago, mes),
      ),
    ),

    // ─── Impuesto nacional al consumo ───
    ...bimestres(anio, mesesIva).flatMap(({ period, anioPago, mes }) =>
      filas(
        { obligation: 'Impuesto Nacional al Consumo (INC) — Bimestral', period, legalBasis: `Arts. 512-1 y ss. E.T.; ${DUR('32')}`, notes: 'Sólo responsables del INC. El de comidas y bebidas de los inscritos en el SIMPLE va en la anual consolidada.' },
        general(anioPago, mes),
      ),
    ),

    // ─── Precios de transferencia ───
    ...filas({ obligation: 'Precios de Transferencia — Declaración Informativa', period: ag, legalBasis: `Art. 260-9 E.T.; ${DUR('28')}`, notes: NOTA_PT }, general(anio, 9)),
    ...filas({ obligation: 'Precios de Transferencia — Documentación Comprobatoria (Informe Local y Maestro)', period: ag, legalBasis: `Art. 260-5 E.T.; ${DUR('29')}, num. 1`, notes: NOTA_PT }, general(anio, 9)),
    ...filas({ obligation: 'Precios de Transferencia — Informe País por País', period: ag, legalBasis: `Art. 260-5 num. 2 E.T.; ${DUR('29')}, num. 2`, notes: 'Plazo único, 10º día hábil de diciembre. Sólo grupos multinacionales del num. 2 del Art. 260-5 E.T.' }, unico(anio, 12, 10)),

    // ─── Impuesto al patrimonio (derogado desde 2027 según fuentes secundarias) ───
    ...(anio <= ULTIMO_ANIO_PATRIMONIO
      ? [
          ...filas({ obligation: 'Impuesto al Patrimonio — Decl + Cuota 1', period: String(anio), legalBasis: `Arts. 292-3 a 298-8 E.T.; ${DUR('53')}`, notes: 'Declaración y pago de la primera cuota.', taxpayerTypes: PN }, general(anio, 5)),
          ...filas({ obligation: 'Impuesto al Patrimonio — Cuota 2', period: String(anio), legalBasis: `Arts. 292-3 a 298-8 E.T.; ${DUR('53')}`, notes: 'Plazo único, 10º día hábil de septiembre.', taxpayerTypes: PN }, unico(anio, 9, 10)),
        ]
      : []),
  ];
}
