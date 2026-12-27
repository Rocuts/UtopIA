// ---------------------------------------------------------------------------
// Inyección de fórmulas en hojas de cálculo (CWE-1236).
//
// Un texto que empieza por = + - @ (o tabulador / retorno) lo interpreta como
// fórmula cualquier programa que abra el archivo como CSV o que vuelva a
// teclear la celda. Los textos que escribe el usuario o el modelo se anteponen
// con un apóstrofo, la marca de «texto literal» de Excel y Sheets.
//
// No se tocan: celdas numéricas, fórmulas que escribe el propio exportador,
// códigos PUC, importes con signo («-1.234,56», «+2,5 %», «-$ 300»), una raya
// sola ni las viñetas de la narrativa («- Los ingresos crecieron…»).
// ---------------------------------------------------------------------------

import type { Workbook } from 'exceljs';

/** Signo seguido sólo de cifras, separadores, moneda o porcentaje. */
const SIGNED_NUMBER_RE = /^[+-][\s\d.,$%]*(?:COP|USD|pp)?\s*$/i;
/** Viñeta de texto corrido, sin llamada a función ni sintaxis DDE/hoja. */
const BULLET_RE = /^[+-]\s+[\p{L}\d«"¿¡(*]/u;
const FORMULA_SYNTAX_RE = /[A-Za-z0-9_.]\(|[|!]|^[+-]\s*[+\-=@]/;

export function neutralizeFormulaText(text: string): string {
  if (!/^[=+\-@\t\r\n]/.test(text)) return text;
  if (SIGNED_NUMBER_RE.test(text)) return text;
  if (BULLET_RE.test(text) && !FORMULA_SYNTAX_RE.test(text)) return text;
  return `'${text}`;
}

/** Aplica `neutralizeFormulaText` a todas las celdas de texto del libro. */
export function neutralizeWorkbookText(workbook: Workbook): void {
  workbook.eachSheet((sheet) => {
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        const { value } = cell;
        // Una celda combinada devuelve el valor de la principal: se escribe una vez.
        if (cell.isMerged && cell.master !== cell) return;
        if (typeof value === 'string') {
          const safe = neutralizeFormulaText(value);
          if (safe !== value) cell.value = safe;
        } else if (value && typeof value === 'object' && 'richText' in value) {
          const full = value.richText.map((r) => r.text).join('');
          if (neutralizeFormulaText(full) !== full) {
            cell.value = { richText: [{ text: "'" }, ...value.richText] };
          }
        }
      });
    });
  });
}
