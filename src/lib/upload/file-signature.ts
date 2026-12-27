// ---------------------------------------------------------------------------
// Tipo real de un archivo por su firma, no por la extensión ni el MIME que
// declara el cliente. Compartido por /api/upload y /api/pyme/uploads.
// ---------------------------------------------------------------------------

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

function hasBytes(buffer: Buffer, bytes: readonly number[], offset = 0): boolean {
  return buffer.length >= offset + bytes.length && bytes.every((b, i) => buffer[offset + i] === b);
}

const ZIP = [0x50, 0x4b, 0x03, 0x04];
const OLE2 = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const PDF = ascii('%PDF');

const isJpeg = (b: Buffer) => hasBytes(b, [0xff, 0xd8, 0xff]);
const isZip = (b: Buffer) => hasBytes(b, ZIP);
const isOle2 = (b: Buffer) => hasBytes(b, OLE2);
const isTiff = (b: Buffer) =>
  hasBytes(b, [0x49, 0x49, 0x2a, 0x00]) || hasBytes(b, [0x4d, 0x4d, 0x00, 0x2a]);

/** Marcas ISO-BMFF de imagen HEIF; un vídeo MP4 también empieza por `ftyp`. */
const HEIF_BRANDS = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'];
const isHeif = (b: Buffer) =>
  hasBytes(b, ascii('ftyp'), 4) && HEIF_BRANDS.includes(b.toString('latin1', 8, 12));

const SIGNATURES: Record<string, (buffer: Buffer) => boolean> = {
  '.pdf': (b) => hasBytes(b, PDF),
  '.xlsx': isZip,
  '.docx': isZip,
  '.xls': isOle2,
  '.doc': isOle2,
  '.jpg': isJpeg,
  '.jpeg': isJpeg,
  '.png': (b) => hasBytes(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  '.gif': (b) => hasBytes(b, ascii('GIF87a')) || hasBytes(b, ascii('GIF89a')),
  '.webp': (b) => hasBytes(b, ascii('RIFF')) && hasBytes(b, ascii('WEBP'), 8),
  '.bmp': (b) => hasBytes(b, ascii('BM')),
  '.tif': isTiff,
  '.tiff': isTiff,
  '.heic': isHeif,
  '.heif': isHeif,
};

/** Binarios que nunca son un .csv/.txt/.md/.json/.xml. */
const isKnownBinary = (b: Buffer) =>
  isZip(b) || isOle2(b) || hasBytes(b, PDF) || isJpeg(b) || hasBytes(b, [0x7f, 0x45, 0x4c, 0x46]);

/** ¿El contenido corresponde a la extensión (con punto y en minúsculas)? */
export function matchesSignature(buffer: Buffer, ext: string): boolean {
  const check = SIGNATURES[ext];
  return check ? check(buffer) : !isKnownBinary(buffer);
}
