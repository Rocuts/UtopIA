// Textos exportados a XLSX no se interpretan como fórmula; números, códigos
// PUC y fórmulas propias quedan intactos.
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';

import { neutralizeFormulaText, neutralizeWorkbookText } from '../formula-guard';

describe('neutralizeFormulaText', () => {
  it.each([
    '=1+1',
    '=HYPERLINK("https://x","y")',
    '+SUM(A1)',
    '-1+1',
    "-2+3+cmd|' /C calc'!A0",
    '- HYPERLINK("https://x")',
    '- =1+1',
    '-- @x',
    '@SUM(A1)',
    '\t=1+1',
    '\r=1+1',
  ])('neutraliza %j', (t) => expect(neutralizeFormulaText(t)).toBe(`'${t}`));

  it.each([
    '',
    '-',
    '—',
    '110505',
    '1105-05',
    '-1.234.567,89',
    '-1234.56',
    '+2,5 %',
    '-$ 300',
    '(1.234)',
    '- Los ingresos (netos) crecieron 5%',
    '- 2,5% de margen',
    'Caja general',
    'a=b',
  ])('no altera %j', (t) => expect(neutralizeFormulaText(t)).toBe(t));
});

describe('neutralizeWorkbookText', () => {
  it('recorre el libro sin tocar números ni fórmulas propias', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Hoja');
    ws.addRow(['=1+1', -5, 110505, '110505', { formula: 'B1+C1', result: 110500 }]);
    ws.addRow([{ richText: [{ text: '=A' }, { text: '1' }] }]);
    ws.getCell('A3').value = '@x';
    ws.mergeCells('A3:C3');
    neutralizeWorkbookText(wb);

    const back = new ExcelJS.Workbook();
    await back.xlsx.load((await wb.xlsx.writeBuffer()) as ArrayBuffer);
    const s = back.getWorksheet('Hoja')!;
    expect(s.getCell('A1').value).toBe("'=1+1");
    expect(s.getCell('B1').value).toBe(-5);
    expect(s.getCell('C1').value).toBe(110505);
    expect(s.getCell('D1').value).toBe('110505');
    expect(s.getCell('E1').value).toMatchObject({ formula: 'B1+C1' });
    expect(s.getCell('A2').text).toBe("'=A1");
    expect(s.getCell('A3').value).toBe("'@x");
  });
});
