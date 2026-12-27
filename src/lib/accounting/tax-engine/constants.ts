// ─── WS1 — Smart-Tax Engine: constantes Colombia 2026 ────────────────────────
//
// UVT (Unidad de Valor Tributario) y umbrales de retención para el hot path,
// sin round-trip a BD. Los valores de la UVT salen del registro único
// `src/lib/normativa/parametros-anuales.ts`: ahí se actualiza cada año.

import { exigirParametro, parametroAnual, valorParaLiquidar } from '@/lib/normativa/parametros-anuales';

export const UVT_2026_COP = exigirParametro('UVT', 2026);
export const UVT_2025_COP = exigirParametro('UVT', 2025);

/**
 * Año gravable de un instante, medido en hora de Colombia (America/Bogota).
 * La UVT se fija por año gravable (Art. 868 E.T.); `getFullYear()` usa la zona
 * del proceso (UTC en Vercel) y trasladaba al año siguiente las operaciones del
 * 31-dic posteriores a las 19:00 hora Colombia (tributario-calc-23).
 */
export function anioColombia(fecha: Date): number {
  if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) {
    throw new RangeError('Fecha inválida para determinar el año gravable.');
  }
  const y = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric' }).format(fecha);
  return Number(y);
}

/** Por qué no hay UVT utilizable para un año (sin norma, o sólo un proyecto). */
export function motivoUvtNoDisponible(year: number): string {
  const proyecto = parametroAnual('UVT', year) ? ' (sólo existe un proyecto de resolución)' : '';
  return `UVT oficial no configurada para ${year}${proyecto}. No se permite usar otro año.`;
}

/**
 * Convierte un valor en UVT a COP para un año dado usando el UVT oficial de
 * ESE año. Sin valor oficial tabulado se bloquea el cálculo; nunca se sustituye
 * por una vigencia distinta. Fuente 2026:
 * https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0238_2025.htm
 */
export function uvtToCopByYear(uvtAmount: number, year: number): number {
  if (!Number.isInteger(year) || !Number.isFinite(uvtAmount) || uvtAmount < 0) {
    throw new RangeError('UVT: año o cantidad inválidos.');
  }
  const exact = valorParaLiquidar('UVT', year);
  if (exact === null) throw new RangeError(motivoUvtNoDisponible(year));
  const result = Math.round(uvtAmount * exact);
  if (!Number.isSafeInteger(result)) throw new RangeError('UVT: resultado fuera del rango monetario seguro.');
  return result;
}

// ---------------------------------------------------------------------------
// Umbrales mínimos de retención en la fuente (DUR 1625/2016, mod. Decreto
// 0572/2025 — bases reducidas restablecidas por el Consejo de Estado,
// providencia CE 30229 del 02-jun-2026, con vigencia desde el 01-jul-2026.
// Entre el 08-may y el 30-jun-2026 rigieron las bases anteriores (4 / 27 UVT).
// El decreto sigue en litigio de fondo: revisar al cierre del proceso.
// ---------------------------------------------------------------------------

/**
 * Servicios generales: no aplica retención si el pago es inferior a 2 UVT
 * (DUR 1625/2016 Art. 1.2.4.4.1, mod. Decreto 0572/2025).
 * RTF_SVC_4 usa este umbral (2 UVT = $104.748 COP 2026).
 */
export const RTF_THRESHOLD_UVT = 2;

/**
 * Compras de bienes y demás "otros ingresos tributarios" (Art. 401 ET,
 * DUR 1625/2016 Arts. 1.2.4.6.9 / 1.2.4.9.1, mod. Decreto 0572/2025):
 * cuantía mínima 10 UVT = $523.740 COP 2026. Incluye arrendamiento de
 * bienes inmuebles (3,5%).
 */
export const RTF_OTROS_INGRESOS_THRESHOLD_UVT = 10;

/**
 * ReteFuente honorarios y comisiones NO tiene umbral mínimo por UVT —
 * se retiene desde el primer peso (Art. 392 ET — honorarios).
 * Se deja la constante en 0 para documentar la decisión explícita.
 */
export const RTF_HONORARIOS_THRESHOLD_UVT = 0;

// ---------------------------------------------------------------------------
// Códigos PUC referenciados por las reglas built-in (Decreto 2706/2012)
// ---------------------------------------------------------------------------

/** IVA generado (por pagar) — pasivo */
export const CUENTA_IVA_GENERADO = '240805';
/** IVA descontable — activo (mayor valor del gasto/activo en Colombia) */
export const CUENTA_IVA_DESCONTABLE = '240810';
/** ReteFuente practicada por servicios (por pagar a DIAN) — pasivo 236525 «Servicios» */
export const CUENTA_RETEFUENTE = '236525';
/** ReteFuente practicada por honorarios — pasivo 236515 «Honorarios» (no 236525) */
export const CUENTA_RETEFUENTE_HONORARIOS = '236515';
/** ICA por pagar — pasivo */
export const CUENTA_ICA = '236805';
/**
 * Cuentas por pagar a proveedores — pasivo 220505 «Proveedores nacionales».
 * 220500 no existe en el PUC (Decreto 2650/1993) ni en el PUC sembrado.
 */
export const CUENTA_CXP_PROVEEDORES = '220505';
/** Gastos generales de publicidad / servicios (ejemplo en smoke test) */
export const CUENTA_GASTO_SERVICIOS = '529505';
