/**
 * Punto de entrada del sistema de calendarios tributarios.
 *
 * Cada año es una entrada de `CALENDARIOS`. Un año sin entrada devuelve vacío:
 * nunca se responde con las fechas de otro. Para agregar uno, ver README.md.
 */

import { parametroAnual, exigirParametro, valorParaLiquidar } from '@/lib/normativa/parametros-anuales';
import type {
  YearCalendar,
  NationalDeadline,
  CityCalendar,
  CalendarTaxpayerType,
} from './types';
import {
  FAMILIAS_SOLO_ESTATICAS_2026,
  NACIONAL_2026,
  OBLIGACIONES_NACIONALES_NO_CUBIERTAS_2026,
} from './nacional-2026';
import { MUNICIPAL_2026 } from './municipal-2026';
import { NACIONAL_2027, OBLIGACIONES_NACIONALES_NO_CUBIERTAS_2027 } from './nacional-2027';
import { MUNICIPAL_2027 } from './municipal-2027';
import { anioBogota } from './vigencia';

export type {
  YearCalendar,
  NationalDeadline,
  CityCalendar,
  CalendarTaxpayerType,
} from './types';
export {
  OBLIGACIONES_NACIONALES_NO_CUBIERTAS_2026,
  FAMILIAS_SOLO_ESTATICAS_2026,
} from './nacional-2026';
export { OBLIGACIONES_NACIONALES_NO_CUBIERTAS_2027 } from './nacional-2027';
export { anioBogota } from './vigencia';

/** UVT 2026, tomada del registro único de parámetros anuales. */
export const UVT_2026 = exigirParametro('UVT', 2026);

function uvtDe(year: number): Pick<YearCalendar, 'uvt' | 'uvtResolution'> {
  return {
    uvt: valorParaLiquidar('UVT', year),
    uvtResolution: parametroAnual('UVT', year)?.norma ?? 'N/D',
  };
}

export const CALENDAR_2026: YearCalendar = {
  year: 2026,
  nationalDecree: 'Decreto 2229 de 2023',
  ...uvtDe(2026),
  lastUpdated: '2026-12-27',
  national: NACIONAL_2026,
  municipal: MUNICIPAL_2026,
};

export const CALENDAR_2027: YearCalendar = {
  year: 2027,
  nationalDecree: 'Decreto 2229 de 2023',
  ...uvtDe(2027),
  lastUpdated: '2026-12-27',
  national: NACIONAL_2027,
  municipal: MUNICIPAL_2027,
};

interface FamiliaEstatica {
  familia: RegExp;
  filas: () => NationalDeadline[];
}

interface EntradaAnual {
  calendario: YearCalendar;
  noCubiertas: readonly string[];
  /** Familias que un snapshot de Postgres puede no traer. */
  familiasEstaticas: readonly FamiliaEstatica[];
}

const FAMILIAS_2027 = [/Activos en el Exterior/i, /SIMPLE/i, /Consumo/i, /Transferencia/i, /^Laboral/i, /^Mercantil/i];

const CALENDARIOS: Readonly<Record<number, EntradaAnual>> = {
  2026: {
    calendario: CALENDAR_2026,
    noCubiertas: OBLIGACIONES_NACIONALES_NO_CUBIERTAS_2026,
    familiasEstaticas: FAMILIAS_SOLO_ESTATICAS_2026,
  },
  2027: {
    calendario: CALENDAR_2027,
    noCubiertas: OBLIGACIONES_NACIONALES_NO_CUBIERTAS_2027,
    familiasEstaticas: FAMILIAS_2027.map((familia) => ({
      familia,
      filas: () => NACIONAL_2027.filter((d) => familia.test(d.obligation)),
    })),
  },
};

/** Años con calendario local, en orden ascendente. */
export const ANIOS_CON_CALENDARIO: readonly number[] = Object.keys(CALENDARIOS).map(Number);

function entrada(year: number): EntradaAnual | null {
  return Object.hasOwn(CALENDARIOS, year) ? CALENDARIOS[year]! : null;
}

// ── Funciones de consulta ──────────────────────────────
// Sin `year`, se usa el año en curso en America/Bogota.

/**
 * Obligaciones nacionales de un año para un dígito de NIT; sin dígito, todas.
 * Año sin calendario → `[]`.
 */
export function getNationalDeadlines(
  nitLastDigit?: number,
  year: number = anioBogota(),
): NationalDeadline[] {
  const filas = entrada(year)?.calendario.national ?? [];
  return nitLastDigit === undefined ? filas : filas.filter((d) => d.nitDigit === nitLastDigit);
}

/** Obligaciones nacionales que el calendario del año declara no cubrir. */
export function getObligacionesNoCubiertas(year: number = anioBogota()): readonly string[] {
  return entrada(year)?.noCubiertas ?? [];
}

/** Familias que se completan desde el dataset estático del año. */
export function getFamiliasSoloEstaticas(year: number = anioBogota()): readonly FamiliaEstatica[] {
  return entrada(year)?.familiasEstaticas ?? [];
}

const normalizar = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Calendario municipal de una ciudad (sin distinguir mayúsculas ni tildes, con
 * coincidencia parcial). Revise `sinResolucion`: puede existir la entrada sin
 * que el municipio haya fijado sus fechas del año.
 */
export function getMunicipalCalendar(
  city: string,
  year: number = anioBogota(),
): CityCalendar | null {
  const buscada = normalizar(city);
  return (
    entrada(year)?.calendario.municipal.find((c) => {
      const nombre = normalizar(c.city);
      return nombre.includes(buscada) || buscada.includes(nombre);
    }) ?? null
  );
}

/** Ciudades con entrada en el calendario municipal del año. */
export function getAvailableCities(year: number = anioBogota()): string[] {
  return entrada(year)?.calendario.municipal.map((c) => c.city) ?? [];
}

/**
 * ¿Aplica la obligación al tipo de contribuyente consultado?
 * Usa `taxpayerTypes` cuando la fila lo trae; las filas del snapshot del cron
 * (src/lib/scrapers/dian-scraper.ts) no lo traen, así que se infiere del
 * nombre. Sin indicio de tipo, aplica a todos.
 */
export function aplicaATipoContribuyente(
  d: NationalDeadline,
  tipo: CalendarTaxpayerType,
): boolean {
  const tipos = d.taxpayerTypes ?? inferirTiposPorNombre(d.obligation);
  return tipos === null || tipos.includes(tipo);
}

function inferirTiposPorNombre(obligation: string): CalendarTaxpayerType[] | null {
  if (/grandes contribuyentes/i.test(obligation)) return ['gran_contribuyente'];
  if (/personas jur[ií]dicas y naturales/i.test(obligation)) {
    return ['persona_juridica', 'persona_natural'];
  }
  if (/personas jur[ií]dicas/i.test(obligation)) return ['persona_juridica'];
  if (/personas naturales/i.test(obligation)) return ['persona_natural'];
  // Art. 292-3 E.T.: sujetos pasivos personas naturales y sucesiones ilíquidas.
  if (/impuesto al patrimonio/i.test(obligation)) return ['persona_natural'];
  return null;
}
