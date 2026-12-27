/**
 * FESTIVOS Y DÍAS NO HÁBILES DE COLOMBIA — FUENTE ÚNICA (módulo puro).
 *
 * Hay DOS conjuntos y no son intercambiables:
 *
 *   1. `festivosNacionales(anio)` — descanso remunerado de ley. Úselo para lo
 *      laboral (recargos, PILA, vacaciones), lo contable y lo comercial.
 *   2. `diasNoHabilesDian(anio)` — los anteriores MÁS el Día Cívico del Decreto
 *      500 de 2024. Úselo SÓLO para contar plazos tributarios nacionales en
 *      días hábiles: el Día Cívico es no hábil para las entidades de la Rama
 *      Ejecutiva nacional (la DIAN corrió sus vencimientos de abril de 2026),
 *      pero no es festivo ni da descanso al trabajador particular.
 *
 * Normas:
 *   - Ley 35 de 1939 y Ley 51 de 1983 (traslado al lunes siguiente).
 *   - Ley 2578 de 2026: 9 de julio, Nuestra Señora del Rosario de Chiquinquirá,
 *     trasladable al lunes. Rige desde 2026 (lunes 13-jul-2026). La DIAN corrió
 *     por ella los vencimientos de julio de 2026 (Comunicado de Prensa 092 del
 *     2-jul-2026).
 *     https://www.dian.gov.co/Prensa/Paginas/NG-Comunicado-de-Prensa-092-2026.aspx
 *     ⚠ La ley está demandada ante la Corte Constitucional, sin decisión
 *     conocida al 27-dic-2026: el festivo del 12-jul-2027 depende de que siga
 *     vigente. Si cae, basta con cerrar `LEY_2578_HASTA`.
 *   - Decreto 500 de 2024: tercer viernes de abril de cada año, «Día Cívico de
 *     la Paz con la Naturaleza».
 *     https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=238215
 *
 * Fechas ISO `YYYY-MM-DD`; toda la aritmética va en UTC.
 */

const MS_POR_DIA = 24 * 60 * 60 * 1000;

/** Primer año de aplicación del festivo de la Ley 2578 de 2026. */
const LEY_2578_DESDE = 2026;
/** Último año de aplicación; `null` mientras la ley siga vigente. */
const LEY_2578_HASTA: number | null = null;
/** Primer año de aplicación del Día Cívico (Decreto 500 de 2024). */
const DECRETO_500_DESDE = 2024;

export interface FestivoNacional {
  fecha: string;
  nombre: string;
  /** `true` si la Ley 51/1983 lo traslada al lunes siguiente. */
  trasladable: boolean;
}

function fechaUtc(anio: number, mes: number, dia: number): Date {
  return new Date(Date.UTC(anio, mes - 1, dia));
}

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function sumarDias(d: Date, dias: number): Date {
  return new Date(d.getTime() + dias * MS_POR_DIA);
}

function lunesSiguiente(d: Date): Date {
  return sumarDias(d, (8 - d.getUTCDay()) % 7);
}

/** Domingo de Pascua gregoriano (algoritmo de Meeus/Jones/Butcher). */
export function domingoDePascua(anio: number): Date {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return fechaUtc(anio, mes, dia);
}

/**
 * Festivos nacionales del año, en orden cronológico. Aplica el régimen de la
 * Ley 51 de 1983 (en vigor desde 1984); para años anteriores no es fiable.
 */
export function listaFestivosNacionales(anio: number): FestivoNacional[] {
  const pascua = domingoDePascua(anio);
  const fijo = (mes: number, dia: number, nombre: string): FestivoNacional => ({
    fecha: iso(fechaUtc(anio, mes, dia)),
    nombre,
    trasladable: false,
  });
  const lunes = (d: Date, nombre: string): FestivoNacional => ({
    fecha: iso(lunesSiguiente(d)),
    nombre,
    trasladable: true,
  });

  const festivos: FestivoNacional[] = [
    fijo(1, 1, 'Año Nuevo'),
    lunes(fechaUtc(anio, 1, 6), 'Reyes Magos'),
    lunes(fechaUtc(anio, 3, 19), 'San José'),
    { fecha: iso(sumarDias(pascua, -3)), nombre: 'Jueves Santo', trasladable: false },
    { fecha: iso(sumarDias(pascua, -2)), nombre: 'Viernes Santo', trasladable: false },
    fijo(5, 1, 'Día del Trabajo'),
    lunes(sumarDias(pascua, 39), 'Ascensión del Señor'),
    lunes(sumarDias(pascua, 60), 'Corpus Christi'),
    lunes(sumarDias(pascua, 68), 'Sagrado Corazón de Jesús'),
    lunes(fechaUtc(anio, 6, 29), 'San Pedro y San Pablo'),
    fijo(7, 20, 'Independencia Nacional'),
    fijo(8, 7, 'Batalla de Boyacá'),
    lunes(fechaUtc(anio, 8, 15), 'Asunción de la Virgen'),
    lunes(fechaUtc(anio, 10, 12), 'Día de la Raza'),
    lunes(fechaUtc(anio, 11, 1), 'Todos los Santos'),
    lunes(fechaUtc(anio, 11, 11), 'Independencia de Cartagena'),
    fijo(12, 8, 'Inmaculada Concepción'),
    fijo(12, 25, 'Navidad'),
  ];
  if (anio >= LEY_2578_DESDE && (LEY_2578_HASTA === null || anio <= LEY_2578_HASTA)) {
    festivos.push(
      lunes(fechaUtc(anio, 7, 9), 'Nuestra Señora del Rosario de Chiquinquirá (Ley 2578 de 2026)'),
    );
  }
  return festivos.sort((x, y) => x.fecha.localeCompare(y.fecha));
}

const cacheFestivos = new Map<number, ReadonlySet<string>>();
const cacheNoHabilesDian = new Map<number, ReadonlySet<string>>();

/** USO LABORAL / CONTABLE: festivos de ley. NO incluye el Día Cívico. */
export function festivosNacionales(anio: number): ReadonlySet<string> {
  let set = cacheFestivos.get(anio);
  if (!set) {
    set = new Set(listaFestivosNacionales(anio).map((f) => f.fecha));
    cacheFestivos.set(anio, set);
  }
  return set;
}

/** Tercer viernes de abril (Decreto 500 de 2024) o `null` antes de 2024. */
export function diaCivicoPazNaturaleza(anio: number): string | null {
  if (anio < DECRETO_500_DESDE) return null;
  const primero = fechaUtc(anio, 4, 1);
  const primerViernes = sumarDias(primero, (5 - primero.getUTCDay() + 7) % 7);
  return iso(sumarDias(primerViernes, 14));
}

/** USO TRIBUTARIO (plazos DIAN): festivos de ley + Día Cívico del Decreto 500. */
export function diasNoHabilesDian(anio: number): ReadonlySet<string> {
  let set = cacheNoHabilesDian.get(anio);
  if (!set) {
    const civico = diaCivicoPazNaturaleza(anio);
    set = new Set([...festivosNacionales(anio), ...(civico ? [civico] : [])]);
    cacheNoHabilesDian.set(anio, set);
  }
  return set;
}

function esFinDeSemana(fechaIso: string): boolean {
  const dia = new Date(`${fechaIso}T00:00:00Z`).getUTCDay();
  return dia === 0 || dia === 6;
}

/** ¿Es festivo de ley? (no evalúa fines de semana) */
export function esFestivoNacional(fechaIso: string): boolean {
  return festivosNacionales(Number(fechaIso.slice(0, 4))).has(fechaIso);
}

/** Lunes a viernes que no es festivo de ley. El Día Cívico SÍ cuenta como hábil. */
export function esDiaHabilLaboral(fechaIso: string): boolean {
  return !esFinDeSemana(fechaIso) && !esFestivoNacional(fechaIso);
}

/** Día hábil para contar plazos ante la DIAN. El Día Cívico NO cuenta. */
export function esDiaHabilDian(fechaIso: string): boolean {
  return !esFinDeSemana(fechaIso) && !diasNoHabilesDian(Number(fechaIso.slice(0, 4))).has(fechaIso);
}

/**
 * Meses para los que se revisaron las normas de días no hábiles que afectan
 * plazos DIAN: de 2026 a enero de 2028 (enero cierra los períodos de 2027).
 * El cálculo aritmético funciona para cualquier año, pero un festivo nuevo o
 * derogado —como el de la Ley 2578— produciría una fecha falsa en silencio.
 * Amplíe el rango sólo después de revisar las normas del año.
 */
export function tieneCoberturaPlazosDian(anio: number, mes: number): boolean {
  return anio === 2026 || anio === 2027 || (anio === 2028 && mes === 1);
}

/**
 * N-ésimo día hábil del mes (desde 1) para plazos DIAN, en ISO.
 * @throws si el mes no tiene cobertura revisada o no tiene `n` días hábiles.
 */
export function nesimoDiaHabilDian(anio: number, mes: number, n: number): string {
  if (!tieneCoberturaPlazosDian(anio, mes)) {
    throw new Error(
      `Sin calendario de festivos verificado para ${anio}-${String(mes).padStart(2, '0')}: ` +
        'no se puede calcular un día hábil sin inventar la fecha.',
    );
  }
  let cuenta = 0;
  for (let d = fechaUtc(anio, mes, 1); d.getUTCMonth() === mes - 1; d = sumarDias(d, 1)) {
    const fecha = iso(d);
    if (esDiaHabilDian(fecha) && ++cuenta === n) return fecha;
  }
  throw new Error(`No hay ${n} días hábiles en ${anio}-${mes}`);
}
