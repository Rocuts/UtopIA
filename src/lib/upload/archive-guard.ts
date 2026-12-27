// ---------------------------------------------------------------------------
// Limites de expansion para archivos subidos (.xlsx / .docx / .pdf)
// ---------------------------------------------------------------------------
// El unico gate de contenido para ambos es el magic byte `PK\x03\x04`, es decir
// el header generico de ZIP: cualquier ZIP pasa. Despues exceljs y mammoth
// descomprimen el archivo entero en memoria y ninguno impone un tope propio,
// asi que unos pocos MB de deflate pueden convertirse en varios GB de XML y
// agotar la RAM de la Function (con `maxDuration = 300` hay tiempo de sobra
// para lograrlo, y el rate limit de 20/min basta para sostenerlo).
//
// El `uncompressedSize` del directorio central NO sirve como control por si
// solo: lo escribe quien construye el archivo y puede declarar 1KB mientras el
// stream entrega GB. Por eso hay dos capas: se rechaza lo declarado cuando ya
// se pasa, y ademas se inflan los streams contra un presupuesto duro de bytes
// REALMENTE producidos, abortando en cuanto se supera.
//
// Los bytes tampoco bastan para una hoja de calculo: exceljs crea un objeto por
// celda y materializa cada rango combinado. Mientras se inflan las hojas se
// cuentan celdas y area combinada, antes de que el parser reserve memoria.
// ---------------------------------------------------------------------------

import zlib from 'node:zlib';

/** Tope de tamano comprimido para contenedores OOXML (el global es 100MB). */
export const MAX_ZIP_CONTAINER_BYTES = 50 * 1024 * 1024;
/** Tope de entradas del ZIP. Un .xlsx/.docx real ronda las decenas. */
const MAX_ZIP_ENTRIES = 2048;
/** Presupuesto de bytes descomprimidos, declarados y reales. */
const MAX_ZIP_UNCOMPRESSED_BYTES = 200 * 1024 * 1024;
/** Techo de pared para el parseo, muy por debajo de `maxDuration`. */
export const DOCUMENT_PARSE_TIMEOUT_MS = 120_000;
/** Tope de hojas de un libro. */
const MAX_WORKSHEETS = 100;
/** Tope de celdas (escritas + materializadas por rangos combinados) del libro. */
const MAX_WORKBOOK_CELLS = 1_000_000;
/** Tope de texto que puede producir un libro al convertirlo a CSV. */
export const MAX_SPREADSHEET_TEXT_CHARS = 25_000_000;

/**
 * Opciones de lectura de exceljs: estos nodos no aportan datos y exceljs
 * expande sus rangos celda a celda.
 */
export const XLSX_READ_OPTIONS = { ignoreNodes: ['dataValidations', 'conditionalFormatting'] };

/** Corta una promesa que no acepta AbortSignal (exceljs, mammoth y pdf-parse no lo exponen). */
export function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label}: el archivo tardo demasiado en procesarse (>${Math.round(ms / 1000)}s).`));
    }, ms);
    work.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); },
    );
  });
}

/** Localiza el End Of Central Directory (puede llevar hasta 64KB de comentario). */
function findEndOfCentralDirectory(buf: Buffer): number {
  const minPos = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}

/** Lee el extra field ZIP64 (id 0x0001) para los campos desbordados a 0xFFFFFFFF. */
function readZip64Extra(
  buf: Buffer,
  start: number,
  length: number,
  need: { compressed: boolean; uncompressed: boolean; localOffset: boolean },
): { compressedSize?: number; uncompressedSize?: number; localOffset?: number } {
  const out: { compressedSize?: number; uncompressedSize?: number; localOffset?: number } = {};
  const end = Math.min(start + length, buf.length);
  let p = start;
  while (p + 4 <= end) {
    const id = buf.readUInt16LE(p);
    const size = buf.readUInt16LE(p + 2);
    if (id === 0x0001) {
      // Orden fijo del spec: uncompressed, compressed, offset local, disco.
      let q = p + 4;
      if (need.uncompressed && q + 8 <= end) { out.uncompressedSize = Number(buf.readBigUInt64LE(q)); q += 8; }
      if (need.compressed && q + 8 <= end) { out.compressedSize = Number(buf.readBigUInt64LE(q)); q += 8; }
      if (need.localOffset && q + 8 <= end) { out.localOffset = Number(buf.readBigUInt64LE(q)); q += 8; }
      return out;
    }
    p += 4 + size;
  }
  return out;
}

/**
 * Infla un stream deflate contando SOLO los bytes que salen, sin retenerlos, y
 * aborta en cuanto se pasa de `limit`. Es la capa que no depende de lo que el
 * archivo declare de si mismo.
 */
function inflatedByteCount(
  slice: Buffer,
  limit: number,
  onChunk?: (chunk: Buffer) => void,
): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const inflater = zlib.createInflateRaw({ finishFlush: zlib.constants.Z_SYNC_FLUSH });
    let total = 0;
    let settled = false;
    inflater.on('data', (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > limit) {
        settled = true;
        inflater.destroy();
        reject(new Error(
          'El archivo comprimido se expande por encima del limite permitido ' +
          `(${Math.round(MAX_ZIP_UNCOMPRESSED_BYTES / (1024 * 1024))}MB descomprimidos).`,
        ));
        return;
      }
      try {
        onChunk?.(chunk);
      } catch (err) {
        settled = true;
        inflater.destroy();
        reject(err);
      }
    });
    inflater.on('end', () => { if (!settled) { settled = true; resolve(total); } });
    // Un stream corrupto no es una bomba: no lo tratamos como ataque y dejamos
    // que el parser real devuelva el mensaje de negocio que corresponda.
    inflater.on('error', () => { if (!settled) { settled = true; resolve(total); } });
    inflater.end(slice);
  });
}

/** `A1:C3` -> 9. Una referencia que no se entiende cuenta como una celda. */
function rangeArea(ref: string): number {
  const m = /^\$?([A-Z]{1,3})\$?(\d{1,7}):\$?([A-Z]{1,3})\$?(\d{1,7})$/i.exec(ref.trim());
  if (!m) return 1;
  const col = (letters: string) =>
    [...letters.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
  return (Math.abs(col(m[3]) - col(m[1])) + 1) * (Math.abs(Number(m[4]) - Number(m[2])) + 1);
}

/**
 * Cuenta celdas y area combinada del XML de las hojas segun sale del inflado.
 * Solo se analiza hasta el ultimo `<` de cada trozo, asi una etiqueta partida
 * entre dos trozos se cuenta una vez.
 */
function createCellCounter(): (chunk: Buffer) => void {
  let cells = 0;
  let pending = '';
  return (chunk) => {
    const text = pending + chunk.toString('latin1');
    const cut = text.lastIndexOf('<');
    const complete = cut < 0 ? '' : text.slice(0, cut);
    // Una etiqueta real no llega a 64KB: no se acumula texto sin fin.
    pending = cut < 0 ? '' : text.slice(cut).slice(0, 65_536);
    cells += complete.match(/<(?:\w+:)?c[\s/>]/g)?.length ?? 0;
    for (const m of complete.matchAll(/<(?:\w+:)?mergeCell\s[^>]*?ref\s*=\s*["']([^"']+)["']/g)) {
      cells += rangeArea(m[1]);
    }
    if (cells > MAX_WORKBOOK_CELLS) {
      throw new Error(
        `El libro supera el maximo de ${MAX_WORKBOOK_CELLS.toLocaleString('es-CO')} celdas.`,
      );
    }
  };
}

/** Parte que identifica cada formato OOXML; un ZIP cualquiera no la tiene. */
const OOXML_MAIN_PART: Record<string, RegExp> = {
  '.xlsx': /^\/?xl\/workbook\.xml$/i,
  // Algunos editores numeran la parte principal (`document2.xml`).
  '.docx': /^\/?word\/document\d*\.xml$/i,
};

/**
 * Verifica que un .xlsx / .docx sea de verdad ese formato y no una bomba de
 * descompresion, ANTES de entregarselo a exceljs o mammoth.
 */
export async function assertOoxmlWithinLimits(
  buffer: Buffer,
  ext: '.xlsx' | '.docx',
): Promise<void> {
  if (buffer.length > MAX_ZIP_CONTAINER_BYTES) {
    throw new Error(
      `Archivo de Office demasiado grande. Maximo ${Math.round(MAX_ZIP_CONTAINER_BYTES / (1024 * 1024))}MB.`,
    );
  }
  const eocd = findEndOfCentralDirectory(buffer);
  if (eocd < 0) {
    throw new Error('El archivo no es un contenedor valido: falta el directorio central del ZIP.');
  }

  let entryCount = buffer.readUInt16LE(eocd + 10);
  let cdOffset = buffer.readUInt32LE(eocd + 16);

  // ZIP64: los campos desbordados viven en el registro extendido.
  if (entryCount === 0xffff || cdOffset === 0xffffffff) {
    const locator = eocd - 20;
    if (locator < 0 || buffer.readUInt32LE(locator) !== 0x07064b50) {
      throw new Error('Contenedor ZIP64 sin localizador valido.');
    }
    const z64 = Number(buffer.readBigUInt64LE(locator + 8));
    if (z64 < 0 || z64 + 56 > buffer.length || buffer.readUInt32LE(z64) !== 0x06064b50) {
      throw new Error('Contenedor ZIP64 con directorio central invalido.');
    }
    entryCount = Number(buffer.readBigUInt64LE(z64 + 32));
    cdOffset = Number(buffer.readBigUInt64LE(z64 + 48));
  }

  if (entryCount > MAX_ZIP_ENTRIES) {
    throw new Error(`El archivo comprimido declara ${entryCount} entradas (maximo ${MAX_ZIP_ENTRIES}).`);
  }

  const entries: Array<{ name: string; method: number; localOffset: number; uncompressedSize: number }> = [];
  let declaredUncompressed = 0;
  let p = cdOffset;
  for (let i = 0; i < entryCount; i++) {
    if (p + 46 > buffer.length || buffer.readUInt32LE(p) !== 0x02014b50) {
      throw new Error('Directorio central del archivo comprimido corrupto.');
    }
    const method = buffer.readUInt16LE(p + 10);
    let compressedSize = buffer.readUInt32LE(p + 20);
    let uncompressedSize = buffer.readUInt32LE(p + 24);
    const fnLen = buffer.readUInt16LE(p + 28);
    const exLen = buffer.readUInt16LE(p + 30);
    const cmLen = buffer.readUInt16LE(p + 32);
    let localOffset = buffer.readUInt32LE(p + 42);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      const z = readZip64Extra(buffer, p + 46 + fnLen, exLen, {
        compressed: compressedSize === 0xffffffff,
        uncompressed: uncompressedSize === 0xffffffff,
        localOffset: localOffset === 0xffffffff,
      });
      compressedSize = z.compressedSize ?? compressedSize;
      uncompressedSize = z.uncompressedSize ?? uncompressedSize;
      localOffset = z.localOffset ?? localOffset;
    }
    declaredUncompressed += uncompressedSize;
    const name = buffer.toString('utf8', p + 46, p + 46 + fnLen);
    entries.push({ name, method, localOffset, uncompressedSize });
    p += 46 + fnLen + exLen + cmLen;
  }

  if (declaredUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
    throw new Error(
      'El archivo comprimido declara mas de ' +
      `${Math.round(MAX_ZIP_UNCOMPRESSED_BYTES / (1024 * 1024))}MB descomprimidos.`,
    );
  }

  if (!entries.some((e) => OOXML_MAIN_PART[ext].test(e.name))) {
    throw new Error('File content does not match its extension.');
  }
  const isWorksheet = (name: string) => /xl\/worksheets\/[^/]+\.xml$/i.test(name);
  const worksheets = entries.filter((e) => isWorksheet(e.name)).length;
  if (worksheets > MAX_WORKSHEETS) {
    throw new Error(`El libro tiene ${worksheets} hojas (maximo ${MAX_WORKSHEETS}).`);
  }
  const countCells = createCellCounter();

  // Segunda capa: bytes reales. `budget` es compartido por todas las entradas.
  let budget = MAX_ZIP_UNCOMPRESSED_BYTES;
  for (const entry of entries) {
    const lh = entry.localOffset;
    if (lh < 0 || lh + 30 > buffer.length || buffer.readUInt32LE(lh) !== 0x04034b50) {
      throw new Error('Cabecera local del archivo comprimido corrupta.');
    }
    const fnLen = buffer.readUInt16LE(lh + 26);
    const exLen = buffer.readUInt16LE(lh + 28);
    const dataStart = lh + 30 + fnLen + exLen;

    // Metodo 0 (stored) y cualquier otro que no sea deflate no pueden expandir
    // el contenido: basta con descontar lo declarado del presupuesto.
    if (entry.method !== 8) {
      budget -= entry.uncompressedSize;
      if (budget < 0) {
        throw new Error('El archivo comprimido excede el limite de descompresion permitido.');
      }
      if (isWorksheet(entry.name)) {
        countCells(buffer.subarray(dataStart, dataStart + entry.uncompressedSize));
      }
      continue;
    }
    // Se infla hasta el final del archivo: zlib se detiene solo al terminar el
    // stream, asi que no se depende del tamano declarado ni de donde diga el
    // archivo que empieza su directorio central (ambos pueden estar falseados).
    budget -= await inflatedByteCount(
      buffer.subarray(dataStart),
      budget,
      isWorksheet(entry.name) ? countCells : undefined,
    );
  }
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

/** Tope de bytes que puede producir UN stream comprimido del PDF. */
const MAX_PDF_STREAM_BYTES = 128 * 1024 * 1024;
/** Tope para streams rotulados como imagen (no se decodifican al leer texto). */
const MAX_PDF_IMAGE_STREAM_BYTES = 512 * 1024 * 1024;
/** Presupuesto conjunto de los streams que no son imagen. */
const MAX_PDF_TOTAL_BYTES = 400 * 1024 * 1024;

function zlibByteCount(slice: Buffer, limit: number): Promise<number | 'exceeded'> {
  return new Promise((resolve) => {
    const inflater = zlib.createInflate({ finishFlush: zlib.constants.Z_SYNC_FLUSH });
    let total = 0;
    inflater.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > limit) {
        inflater.destroy();
        resolve('exceeded');
      }
    });
    inflater.on('end', () => resolve(total));
    // Stream corrupto o cifrado: no se expande aqui; lo juzga el parser.
    inflater.on('error', () => resolve(total));
    inflater.end(slice);
  });
}

/**
 * Rechaza un PDF cuyos streams FlateDecode se expanden sin medida. Se miden los
 * bytes producidos, no los `/Length` declarados.
 */
export async function assertPdfWithinLimits(buffer: Buffer): Promise<void> {
  const tooLarge = () =>
    new Error('El PDF se expande por encima del limite permitido al descomprimirse.');
  let budget = MAX_PDF_TOTAL_BYTES;
  let from = 0;
  for (;;) {
    const at = buffer.indexOf('stream', from, 'latin1');
    if (at < 0) return;
    from = at + 6;
    if (buffer.toString('latin1', Math.max(0, at - 3), at) === 'end') continue;

    let start = from;
    if (buffer[start] === 0x0d) start += 1;
    if (buffer[start] === 0x0a) start += 1;
    const before = buffer.toString('latin1', Math.max(0, at - 4096), at);
    const dict = before.slice(before.lastIndexOf(' obj') + 1);
    // Dos compresiones encadenadas multiplican la expansion y ningun generador
    // corriente de PDF las usa.
    if ((dict.match(/\/(?:FlateDecode|Fl)\b/g)?.length ?? 0) > 1) throw tooLarge();

    const end = buffer.indexOf('endstream', start, 'latin1');
    const slice = buffer.subarray(start, end < 0 ? buffer.length : end);
    if ((slice[0] & 0x0f) !== 8) continue; // no es una cabecera zlib

    const isImage = /\/Subtype\s*\/Image\b/.test(dict);
    const limit = isImage ? MAX_PDF_IMAGE_STREAM_BYTES : Math.min(MAX_PDF_STREAM_BYTES, budget);
    const produced = await zlibByteCount(slice, limit);
    if (produced === 'exceeded') throw tooLarge();
    if (!isImage) budget -= produced;
    from = end < 0 ? buffer.length : end;
  }
}
