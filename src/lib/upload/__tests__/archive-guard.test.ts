// Topes de expansión de archivos subidos y tipo real por firma.
import zlib from 'node:zlib';
import { Workbook } from 'exceljs';
import { describe, expect, it } from 'vitest';

import { assertOoxmlWithinLimits, assertPdfWithinLimits } from '../archive-guard';
import { matchesSignature } from '../file-signature';

interface Part {
  name: string;
  data: Buffer | string;
  /** Tamaño descomprimido que DECLARA el archivo (por defecto, el real). */
  declared?: number;
}

/** ZIP mínimo; `directoryFirst` coloca el directorio central antes de los datos. */
function zip(parts: Part[], directoryFirst = false): Buffer {
  const items = parts.map((p) => {
    const raw = Buffer.from(p.data);
    const packed = zlib.deflateRawSync(raw);
    const name = Buffer.from(p.name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(p.declared ?? raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    return { name, packed, declared: p.declared ?? raw.length, local: Buffer.concat([local, name, packed]) };
  });
  const cdSize = items.reduce((n, i) => n + 46 + i.name.length, 0);
  const magic = directoryFirst ? Buffer.from([0x50, 0x4b, 0x03, 0x04]) : Buffer.alloc(0);
  let offset = directoryFirst ? magic.length + cdSize : 0;
  const cdOffset = directoryFirst ? magic.length : items.reduce((n, i) => n + i.local.length, 0);
  const directory = Buffer.concat(
    items.map((i) => {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(0x02014b50, 0);
      h.writeUInt16LE(8, 10);
      h.writeUInt32LE(i.packed.length, 20);
      h.writeUInt32LE(i.declared, 24);
      h.writeUInt16LE(i.name.length, 28);
      h.writeUInt32LE(offset, 42);
      offset += i.local.length;
      return Buffer.concat([h, i.name]);
    }),
  );
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(items.length, 8);
  eocd.writeUInt16LE(items.length, 10);
  eocd.writeUInt32LE(directory.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);
  const data = items.map((i) => i.local);
  return directoryFirst
    ? Buffer.concat([magic, directory, ...data, eocd])
    : Buffer.concat([...data, directory, eocd]);
}

const BOOK: Part = { name: 'xl/workbook.xml', data: '<workbook/>' };
const sheet = (data: string): Part => ({ name: 'xl/worksheets/sheet1.xml', data });
const BOMB = Buffer.alloc(201 * 1024 * 1024);

describe('assertOoxmlWithinLimits', () => {
  it('acepta un libro real y uno con celdas combinadas', async () => {
    const wb = new Workbook();
    const ws = wb.addWorksheet('Balance');
    for (let i = 0; i < 2000; i++) ws.addRow([110505 + i, 'Caja, general', i / 3]);
    ws.mergeCells('E1:H40');
    await assertOoxmlWithinLimits(Buffer.from(await wb.xlsx.writeBuffer()), '.xlsx');
  });

  it('un ZIP cualquiera no pasa por .xlsx ni por .docx', async () => {
    const other = zip([{ name: 'nota.txt', data: 'hola' }]);
    await expect(assertOoxmlWithinLimits(other, '.xlsx')).rejects.toThrow(/does not match/);
    await expect(assertOoxmlWithinLimits(zip([BOOK]), '.docx')).rejects.toThrow(/does not match/);
    await assertOoxmlWithinLimits(zip([{ name: 'word/document.xml', data: '<w/>' }]), '.docx');
    await assertOoxmlWithinLimits(zip([{ name: 'word/document2.xml', data: '<w/>' }]), '.docx');
  });

  it('mide los bytes reales aunque el tamaño declarado sea falso', async () => {
    await expect(
      assertOoxmlWithinLimits(zip([BOOK, { name: 'x.bin', data: BOMB, declared: 10 }]), '.xlsx'),
    ).rejects.toThrow(/expande/);
  });

  it('también cuando el directorio central va antes que los datos', async () => {
    await expect(
      assertOoxmlWithinLimits(zip([BOOK, { name: 'x.bin', data: BOMB, declared: 10 }], true), '.xlsx'),
    ).rejects.toThrow(/expande/);
  });

  it('limita celdas, área combinada y hojas', async () => {
    const justas = '<c r="A1"/>'.repeat(1_000_000);
    await assertOoxmlWithinLimits(zip([BOOK, sheet(`<cols><col/></cols>${justas}<fin/>`)]), '.xlsx');
    await expect(
      assertOoxmlWithinLimits(zip([BOOK, sheet(`${justas}<c r="A2"/><fin/>`)]), '.xlsx'),
    ).rejects.toThrow(/celdas/);
    await expect(
      assertOoxmlWithinLimits(zip([BOOK, sheet('<mergeCell ref="A1:XFD1048576"/><fin/>')]), '.xlsx'),
    ).rejects.toThrow(/celdas/);
    const sheets = Array.from({ length: 101 }, (_, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: '<x/>',
    }));
    await expect(assertOoxmlWithinLimits(zip([BOOK, ...sheets]), '.xlsx')).rejects.toThrow(/hojas/);
  });
});

describe('assertPdfWithinLimits', () => {
  const pdf = (dict: string, data: Buffer) =>
    Buffer.concat([
      Buffer.from(`%PDF-1.7\n4 0 obj\n<<${dict}/Length ${data.length}>>\nstream\n`),
      data,
      Buffer.from('\nendstream\nendobj\n%%EOF'),
    ]);

  it('acepta contenido normal, imágenes grandes y streams sin comprimir', async () => {
    await assertPdfWithinLimits(pdf('/Filter/FlateDecode', zlib.deflateSync('BT (Hola) Tj ET')));
    await assertPdfWithinLimits(pdf('/Subtype/Image/Filter/FlateDecode', zlib.deflateSync(BOMB)));
    await assertPdfWithinLimits(pdf('', Buffer.from('BT (stream) Tj ET')));
  });

  it('rechaza la expansión desmedida y la doble compresión', async () => {
    await expect(
      assertPdfWithinLimits(pdf('/Filter/FlateDecode', zlib.deflateSync(BOMB))),
    ).rejects.toThrow(/PDF/);
    await expect(
      assertPdfWithinLimits(pdf('/Filter[/FlateDecode /FlateDecode]', zlib.deflateSync('x'))),
    ).rejects.toThrow(/PDF/);
  });
});

describe('matchesSignature', () => {
  const b = (s: string) => Buffer.from(s, 'latin1');
  it.each([
    ['.webp', 'RIFF\0\0\0\0WEBPVP8 ', true],
    ['.webp', 'RIFF\0\0\0\0WAVEfmt ', false],
    ['.heic', '\0\0\0\x18ftypheic', true],
    ['.heic', '\0\0\0\x18ftypmp42', false],
    ['.tif', 'MM\0*', true],
    ['.tif', 'II*\0', true],
    ['.pdf', '%PDF-1.7', true],
    ['.pdf', '<html>', false],
    ['.csv', 'codigo,nombre', true],
    ['.csv', 'PK\x03\x04...', false],
    ['.txt', '%PDF-1.7', false],
    ['.png', '', false],
  ])('%s %j → %s', (ext, content, expected) => {
    expect(matchesSignature(b(content), ext)).toBe(expected);
  });
});
