import { NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { uploadContextSchema, blobUploadSchema, ALLOWED_UPLOAD_EXTENSIONS, MAX_UPLOAD_SIZE } from '@/lib/validation/schemas';
import {
  assertOoxmlWithinLimits,
  assertPdfWithinLimits,
  DOCUMENT_PARSE_TIMEOUT_MS,
  MAX_SPREADSHEET_TEXT_CHARS,
  MAX_ZIP_CONTAINER_BYTES,
  withTimeout,
  XLSX_READ_OPTIONS,
} from '@/lib/upload/archive-guard';
import { matchesSignature } from '@/lib/upload/file-signature';
import { BodyTooLargeError, readLimited } from '@/lib/security/read-limited';
import { toJsonSafe } from '@/lib/preprocessing/json-safe';
import { workspaceAuthResponse } from '@/lib/auth/workspace-auth-response';
import { getOrCreateWorkspace } from '@/lib/db/workspace';
import { requireAuthSession } from '@/lib/auth/require-session';
import { addDocumentsToStore, invalidateVectorStore, getStoragePath } from '@/lib/rag/vectorstore';
import {
  preprocessTrialBalance,
  type PreprocessedBalance,
} from '@/lib/preprocessing/trial-balance';
import {
  descartarConfirmacionesDelArchivo,
  MARCA_XLSX_A_CENTAVOS,
  parseUploadedTrialBalanceText,
  TrialBalanceIngestError,
} from '@/lib/preprocessing/raw-data';
import {
  sanitizeSheetLabel,
  xlsxRowLosesDecimals,
  xlsxRowToCsvLine,
  type XlsxNumberPrecision,
} from '@/lib/upload/xlsx-csv';
import {
  escribirDirectivasIngesta,
  leerCampoUnidad,
  type UnidadMonetaria,
  type UploadUnitInfo,
} from '@/lib/upload/ingest-directives';
import { generateText } from 'ai';
import { MODELS } from '@/lib/config/models';
import fs from 'fs';
import path from 'path';

// Vercel Fluid Compute: 300s ceiling for OCR-heavy uploads.
// `export const runtime = 'nodejs'` removido en Ola 2: incompatible con
// `nextConfig.cacheComponents: true` (nodejs es default).
export const maxDuration = 300;

const uploadsPath = getStoragePath('uploads');

/**
 * Elimina el Byte Order Mark (U+FEFF) al inicio de archivos UTF-8.
 * Editores de Windows (Excel, Notepad) guardan con BOM y el caracter
 * contamina las primeras palabras cuando el LLM lee el texto literal.
 */
function stripBOM(text: string): string {
  return text.replace(/^\uFEFF/, '');
}

/**
 * Extract text from a scanned (image-only) PDF.
 * Envia el PDF como file part al modelo multimodal via AI SDK con el provider
 * `@ai-sdk/openai` (auth con `OPENAI_API_KEY` directo, sin gateway). El modelo
 * configurado en MODELS.OCR (default `gpt-5.4`) acepta `application/pdf` como
 * file part nativo (ver docs AI SDK 02-foundations/03-prompts.mdx).
 *
 * `generateText` con file part hace OCR multipagina y devuelve texto plano. Sin
 * necesidad de la Responses API ni de fallback a Vision por pagina.
 *
 * @param buffer   - Raw PDF bytes.
 * @param filename - Original filename.
 * @returns Extracted text from all pages.
 */
async function extractTextFromScannedPDF(buffer: Buffer, filename: string): Promise<string> {
  const { text } = await generateText({
    model: MODELS.OCR,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text:
              'Este es un documento PDF escaneado con informacion contable/tributaria colombiana. ' +
              'Extrae TODO el texto de TODAS las paginas. Preserva la estructura de tablas usando markdown tables. ' +
              'Incluye todos los numeros, fechas, NITs y referencias legales exactamente como aparecen. ' +
              'Si una pagina no tiene texto, omitela. Procesa TODAS las paginas del documento.',
          },
          {
            type: 'file',
            mediaType: 'application/pdf',
            data: buffer,
            filename, // opcional; algunos providers la usan como hint
          },
        ],
      },
    ],
    abortSignal: AbortSignal.timeout(120_000), // 2 min timeout para PDFs escaneados grandes
  });

  const extracted = text?.trim();
  if (!extracted) {
    throw new Error('No se pudo extraer texto del PDF escaneado.');
  }
  return extracted;
}

/**
 * Extract text from an image file using Vision OCR (AI SDK + @ai-sdk/openai).
 * Envia la imagen como data URL al modelo multimodal (MODELS.OCR, default
 * `gpt-5.4`) usando `OPENAI_API_KEY` directo (sin gateway).
 *
 * Nota: el shape `{ type: 'image', image: <data URL> }` esta documentado en
 * node_modules/ai/docs/02-foundations/03-prompts.mdx. `mediaType` es opcional
 * cuando se pasa un data URL (el MIME ya esta embebido). El default del modelo
 * `gpt-5.4` es razonable para OCR.
 *
 * @param buffer   - Raw image bytes.
 * @param filename - Original filename (used for logging / MIME detection).
 * @returns Extracted text from the image.
 */
async function extractTextFromImage(buffer: Buffer, filename: string): Promise<string> {
  const ext = path.extname(filename).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.tiff': 'image/tiff',
    '.tif': 'image/tiff',
    '.heic': 'image/heic',
  };
  const mime = mimeMap[ext] || 'image/png';
  const base64 = buffer.toString('base64');
  const dataUrl = `data:${mime};base64,${base64}`;

  const { text } = await generateText({
    model: MODELS.OCR,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: 'Extract ALL text from this scanned document. Preserve table structure using markdown tables. Include all numbers, dates, and legal references exactly as shown.',
          },
          {
            type: 'image',
            image: dataUrl,
          },
        ],
      },
    ],
    maxOutputTokens: 8192,
    abortSignal: AbortSignal.timeout(90_000), // 90s timeout para OCR de imagen
  });

  const extracted = text?.trim();
  if (!extracted) {
    throw new Error('Vision API returned no text for the image.');
  }
  return extracted;
}

// Supported file types and their text extractors
async function extractText(
  buffer: Buffer,
  filename: string,
  // P4-a: con la unidad confirmada en miles / millones las celdas numéricas
  // del XLSX conservan todos sus decimales (dos decimales de la unidad no son
  // centavos); en pesos se redondean al centavo como siempre.
  xlsxPrecision: XlsxNumberPrecision = 'cents',
): Promise<string> {
  const ext = path.extname(filename).toLowerCase();

  if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file type. Supported: ${[...ALLOWED_UPLOAD_EXTENSIONS].join(', ')}`);
  }

  // Tipo real por firma: la extension y el MIME los elige el cliente.
  if (!matchesSignature(buffer, ext)) {
    throw new Error('File content does not match its extension.');
  }

  // Formatos que van a un parser que descomprime/desestructura el archivo
  // entero en memoria (exceljs, mammoth): tope de tamano por debajo del global
  // de 100MB, porque aqui el costo no es el binario sino lo que expande.
  if (ext === '.xlsx' || ext === '.docx' || ext === '.doc') {
    if (buffer.length > MAX_ZIP_CONTAINER_BYTES) {
      throw new Error(
        `Archivo de Office demasiado grande. Maximo ${Math.round(MAX_ZIP_CONTAINER_BYTES / (1024 * 1024))}MB.`,
      );
    }
    // .doc es OLE2, no ZIP: solo aplica el tope de tamano y el timeout.
    if (ext === '.xlsx' || ext === '.docx') {
      await assertOoxmlWithinLimits(buffer, ext);
    }
  }

  // --- Image files: OCR via OpenAI Vision API ---
  if (['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.tiff', '.tif', '.heic'].includes(ext)) {
    return extractTextFromImage(buffer, filename);
  }

  // --- Word documents (.docx) ---
  if (ext === '.docx') {
    const mammoth = await import('mammoth');
    const result = await withTimeout(
      mammoth.extractRawText({ buffer }),
      DOCUMENT_PARSE_TIMEOUT_MS,
      'DOCX',
    );
    if (!result.value.trim()) {
      throw new Error('El documento Word esta vacio o no contiene texto extraible.');
    }
    return result.value;
  }

  // --- Old Word format (.doc) ---
  if (ext === '.doc') {
    try {
      const mammoth = await import('mammoth');
      const result = await withTimeout(
        mammoth.extractRawText({ buffer }),
        DOCUMENT_PARSE_TIMEOUT_MS,
        'DOC',
      );
      if (result.value.trim()) return result.value;
    } catch {
      // mammoth has limited .doc support — fall through to error
    }
    throw new Error(
      'DOC_FORMAT: El formato .doc (Word 97-2003) tiene soporte limitado. ' +
      'Por favor guarde el archivo como .docx (Word moderno) e intentelo de nuevo.'
    );
  }

  // --- Old Excel format (.xls) ---
  if (ext === '.xls') {
    throw new Error(
      'XLS_FORMAT: El formato .xls (Excel 97-2003) no esta soportado. ' +
      'Por favor guarde el archivo como .xlsx (Excel moderno) e intentelo de nuevo.'
    );
  }

  if (ext === '.txt' || ext === '.md') {
    return stripBOM(buffer.toString('utf-8'));
  }

  if (['.csv', '.json', '.xml'].includes(ext)) {
    return stripBOM(buffer.toString('utf-8'));
  }

  if (ext === '.pdf') {
    const { PDFParse } = await import('pdf-parse');
    await assertPdfWithinLimits(buffer);
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    let text: string;
    try {
      const result = await withTimeout(parser.getText(), DOCUMENT_PARSE_TIMEOUT_MS, 'PDF');
      text = result.text;
    } finally {
      await parser.destroy().catch(() => undefined);
    }

    // Detect scanned / image-only PDFs: if extracted text is suspiciously
    // short relative to file size, the PDF is likely image-based.
    // Instead of rejecting, try OCR via GPT-4o Responses API.
    const estimatedPages = Math.max(1, Math.ceil(buffer.length / 100_000));
    const charsPerPage = text.trim().length / estimatedPages;
    if (text.trim().length < 50 || charsPerPage < 50) {
      try {
        return await extractTextFromScannedPDF(buffer, filename);
      } catch (ocrError) {
        console.warn(
          '[upload] Scanned PDF OCR failed, falling back to error:',
          ocrError instanceof Error ? ocrError.message : ocrError,
        );
        throw new Error(
          'SCANNED_PDF: Este PDF parece ser una imagen escaneada. ' +
          'No fue posible extraer el texto automaticamente. ' +
          'Intente subir capturas de cada pagina como imagenes (.jpg o .png) ' +
          'para que 1+1 las procese con OCR.'
        );
      }
    }

    return text;
  }

  if (ext === '.xlsx') {
    const { Workbook } = await import('exceljs');
    const workbook = new Workbook();
    await withTimeout(
      workbook.xlsx.load(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer, XLSX_READ_OPTIONS),
      DOCUMENT_PARSE_TIMEOUT_MS,
      'XLSX',
    );
    const blocks: string[] = [];
    // recalculo-final2-04: sin unidad confirmada las celdas se leen a
    // centavos; si alguna perdió decimales, el texto lo declara para que una
    // confirmación posterior de miles/millones no reexprese cifras redondeadas.
    let perdioDecimales = false;
    let textChars = 0;
    workbook.eachSheet((worksheet) => {
      const rows: string[] = [];
      worksheet.eachRow((row) => {
        // row.values es un array sparse con shapes heterogeneos por celda
        // (formulas, hyperlinks, rich text, errores, Date). xlsxRowToCsvLine
        // los convierte a texto y escapa cada campo segun RFC 4180: un nombre
        // de cuenta con coma ("Propiedades, planta y equipo") ya no desplaza
        // las columnas (ingesta-05).
        const line = xlsxRowToCsvLine(row.values as unknown[], rows.length === 0, xlsxPrecision);
        // Filas sin ningún valor (sólo formato) no aportan: si quedaran
        // primeras, el parser las tomaría como encabezado.
        if (/^,*$/.test(line)) return;
        if (xlsxPrecision === 'cents' && !perdioDecimales) {
          perdioDecimales = xlsxRowLosesDecimals(row.values as unknown[]);
        }
        rows.push(line);
        textChars += line.length;
        if (textChars > MAX_SPREADSHEET_TEXT_CHARS) {
          throw new Error('El libro produce demasiado texto. Elimine columnas o filas vacias con formato.');
        }
      });
      if (rows.length === 0) return;
      // Cada hoja viaja como bloque etiquetado con su NOMBRE. El periodo lo
      // decide `parseUploadedTrialBalanceText` (raw-data.ts): encabezados con
      // año explicito mandan sobre el nombre de la hoja; mes y año del nombre
      // distinguen hojas del mismo ejercicio.
      blocks.push(`[period=${sanitizeSheetLabel(worksheet.name)}]\n${rows.join('\n')}\n[/period]`);
    });
    const text = blocks.join('\n\n');
    return perdioDecimales && text ? `${text}\n\n${MARCA_XLSX_A_CENTAVOS}` : text;
  }

  throw new Error('Unsupported file type.');
}

// ---------------------------------------------------------------------------
// Smart Document Classifier — zero LLM, keyword heuristics
// ---------------------------------------------------------------------------

type DetectedCaseType =
  | 'niif_report'
  | 'dian_defense'
  | 'tax_refund'
  | 'due_diligence'
  | 'tax_planning'
  | 'transfer_pricing'
  | 'business_valuation'
  | 'fiscal_audit_opinion'
  | 'tax_reconciliation'
  | 'feasibility_study'
  | 'financial_intel'
  | null;

function classifyDocument(text: string, filename: string, ext: string): DetectedCaseType {
  const lower = text.toLowerCase();
  const fname = filename.toLowerCase();

  // Trial balance / balance de prueba → NIIF Report
  if (ext === '.csv' || ext === '.xlsx' || ext === '.xls') {
    const accountPatterns = /\b(1[0-9]{3}|2[0-9]{3}|3[0-9]{3}|4[0-9]{3}|5[0-9]{3}|6[0-9]{3}|7[0-9]{3})\b/g;
    const matches = lower.match(accountPatterns);
    if (matches && matches.length > 10) return 'niif_report';
    if (fname.includes('balance') || fname.includes('prueba') || fname.includes('trial')) return 'niif_report';
    if (fname.includes('puc') || fname.includes('auxiliar')) return 'niif_report';
  }

  // DIAN acts
  if (lower.includes('requerimiento ordinario') || lower.includes('requerimiento especial')
      || lower.includes('liquidacion oficial') || lower.includes('pliego de cargos')
      || lower.includes('emplazamiento para declarar')
      || (lower.includes('dian') && lower.includes('requerimiento'))) {
    return 'dian_defense';
  }

  // Tax refund
  if ((lower.includes('saldo a favor') || lower.includes('devolucion'))
      && (lower.includes('iva') || lower.includes('renta') || lower.includes('retencion'))) {
    return 'tax_refund';
  }

  // Transfer pricing
  if (lower.includes('precios de transferencia') || lower.includes('plena competencia')
      || lower.includes('arm') || lower.includes('vinculado economico')
      || lower.includes('formato 1125') || lower.includes('art. 260')) {
    return 'transfer_pricing';
  }

  // Tax reconciliation
  if (lower.includes('conciliacion fiscal') || lower.includes('formato 2516')
      || lower.includes('impuesto diferido') || lower.includes('diferencias temporarias')
      || lower.includes('art. 772')) {
    return 'tax_reconciliation';
  }

  // Fiscal audit / revisoria
  if (lower.includes('dictamen') || lower.includes('revisoria fiscal')
      || lower.includes('revisor fiscal') || lower.includes('nia 700')
      || lower.includes('empresa en marcha') || lower.includes('going concern')) {
    return 'fiscal_audit_opinion';
  }

  // Valuation
  if (lower.includes('valoracion') || lower.includes('valuation')
      || lower.includes('flujo descontado') || lower.includes('dcf')
      || lower.includes('multiplos') || lower.includes('ebitda')) {
    return 'business_valuation';
  }

  // Due diligence
  if (lower.includes('due diligence') || lower.includes('debida diligencia')
      || (lower.includes('diagnostico') && lower.includes('financiero'))) {
    return 'due_diligence';
  }

  // Feasibility
  if (lower.includes('factibilidad') || lower.includes('feasibility')
      || lower.includes('estudio de mercado') || lower.includes('vpn')
      || (lower.includes('tir') && lower.includes('inversion'))) {
    return 'feasibility_study';
  }

  // Tax planning
  if (lower.includes('planeacion tributaria') || lower.includes('optimizacion fiscal')
      || lower.includes('regimen simple') || lower.includes('zona franca')
      || lower.includes('zomac') || lower.includes('beneficio tributario')) {
    return 'tax_planning';
  }

  // Financial statements / EEFF → could be NIIF report or financial intel
  if (lower.includes('estado de situacion financiera') || lower.includes('estado de resultados')
      || lower.includes('balance general') || lower.includes('flujo de efectivo')
      || (lower.includes('activo') && lower.includes('pasivo') && lower.includes('patrimonio'))) {
    return 'niif_report';
  }

  return null;
}

// ---------------------------------------------------------------------------
// processDocument — pipeline comun de extraccion + RAG + preprocessing +
// clasificacion. Ambos caminos de POST (JSON via Vercel Blob, multipart legado)
// lo invocan despues de obtener el buffer. Lanza un `UploadError` con `status`
// para los fallos esperables (400) y deja que los inesperados burbujeen (500).
// ---------------------------------------------------------------------------

class UploadError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'UploadError';
    this.status = status;
  }
}

/** Forma de la respuesta JSON — identica para ambos caminos. */
interface ProcessDocumentResult {
  success: true;
  filename: string;
  chunks: number;
  /**
   * Texto para el chat y el RAG por conversacion. En un balance preprocesado
   * lleva el informe de validacion antepuesto (`…DATOS ORIGINALES:\n<datos>`).
   * NO es re-parseable como CSV: para el pipeline NIIF usar `rawData`.
   */
  extractedText: string;
  /**
   * Texto extraido SIN el informe de validacion: el CSV original o los
   * bloques `[period=<hoja>]` del XLSX. Es lo que /api/financial-report/niif
   * espera en `rawData` para re-derivar el preprocesado en servidor.
   */
  rawData: string;
  validationReport: string | undefined;
  detectedCaseType: DetectedCaseType;
  isTrialBalance: boolean;
  preprocessed: PreprocessedBalance | null;
  detectedPeriods: string[];
  /** Avisos de ingesta no bloqueantes (p. ej. codigos repetidos sumados). */
  ingestWarnings: string[];
  /**
   * Motivos por los que un balance no se pudo preprocesar (p. ej. dos hojas
   * con cifras distintas para el mismo periodo). El informe NIIF los devuelve
   * como 422 si se intenta generar con este archivo.
   */
  ingestErrors: string[];
  /**
   * P4-a: unidad de los importes. `requiresConfirmation` = el archivo declara
   * "en miles / millones" y el usuario aún no confirmó la unidad: el balance
   * sigue bloqueado (motivo en `preprocessed…integrityReasons`) hasta que el
   * cliente reenvíe el archivo con `unitMultiplier`. `null` si el documento no
   * es un balance tabular.
   */
  unit: UploadUnitInfo | null;
  message: string;
}

/** Extensiones cuyo texto se preprocesa como balance de prueba. */
const TABULAR_EXTENSIONS = new Set(['.csv', '.xlsx', '.xls']);

interface ProcessDocumentOptions {
  /**
   * Unidad CONFIRMADA por el usuario (`unitMultiplier` de la solicitud). Se
   * aplica en centavos exactos y viaja como directiva en `rawData`.
   */
  unidadConfirmada?: UnidadMonetaria | null;
}

async function processDocument(
  buffer: Buffer,
  filename: string,
  contextLabel: string,
  options: ProcessDocumentOptions = {},
): Promise<ProcessDocumentResult> {
  const unidadConfirmada = options.unidadConfirmada ?? null;
  // Validate extension before any processing
  const ext = path.extname(filename).toLowerCase();
  if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    throw new UploadError('Unsupported file type.');
  }

  if (buffer.length > MAX_UPLOAD_SIZE) {
    throw new UploadError('Archivo demasiado grande. Máximo 100MB.');
  }

  // La confirmación de unidad sólo existe para balances tabulares: en un PDF
  // o una imagen reprocesar volvería a facturar la lectura OCR sin efecto.
  if (unidadConfirmada && !TABULAR_EXTENSIONS.has(ext)) {
    throw new UploadError('unitMultiplier sólo aplica a balances CSV, XLSX o XLS.');
  }

  let text: string;
  try {
    text = await extractText(
      buffer,
      filename,
      unidadConfirmada === 'miles' || unidadConfirmada === 'millones' ? 'full' : 'cents',
    );
  } catch (extractError) {
    // Return the specific error message so the frontend can display actionable feedback
    const message = extractError instanceof Error
      ? extractError.message
      : 'Could not process file.';
    throw new UploadError(message);
  }

  // Las directivas de ingesta (P4) sólo las escriben el servidor, con los
  // campos de la solicitud (`unitMultiplier`), y el intake al enviar. Un
  // archivo que ya las trae no puede confirmarse a sí mismo: la unidad se
  // reexpresaría y el informe diría "por confirmación del usuario" sin que el
  // usuario eligiera nada. Tampoco cuentan tras un informe de validación
  // imitado ("# INFORME DE VALIDACION…/DATOS ORIGINALES:", ICU-01): el informe
  // es texto derivado que sólo antepone este servidor. Se descartan con aviso
  // y la unidad declarada vuelve a pedir confirmación.
  const delArchivo = descartarConfirmacionesDelArchivo(text);
  text = delArchivo.text;

  if (!text.trim()) {
    throw new UploadError(
      `File "${filename}" is empty or could not be read. Verify the file contains readable content.`,
    );
  }

  // -----------------------------------------------------------------
  // Vectorization (RAG) — Neon pgvector. Hybrid BM25+cosine search.
  // Non-critical: si falla la insercion, el texto extraido sigue llegando
  // a los agentes via documentContext. Los uploads de usuario SIEMPRE se
  // scopean a un workspace (getOrCreateWorkspace garantiza uno): un chunk
  // con workspace_id NULL entra al pool global y seria recuperable por
  // CUALQUIER tenant via search_docs (leak cross-tenant). Si no se puede
  // resolver workspace, NO indexamos en el RAG global — el texto sigue
  // disponible para el agente via documentContext (per-conversacion).
  // -----------------------------------------------------------------
  // Un reenvío con la unidad confirmada (P4-a) reprocesa un archivo que ya se
  // indexó y copió en la primera subida: se omite para no duplicar fragmentos
  // en el store vectorial (cada búsqueda los recuperaría dos veces).
  const isUnitConfirmationReprocess = unidadConfirmada !== null;
  let workspaceId: string | undefined;
  if (!isUnitConfirmationReprocess) {
    try {
      workspaceId = (await getOrCreateWorkspace()).id;
    } catch (err) {
      // Sin sesión no hay tenant: se responde 401 en vez de procesar (y
      // facturar OCR en) un archivo que no pertenece a nadie.
      if (workspaceAuthResponse(err)) throw err;
      workspaceId = undefined;
    }
  }
  const chunksCount = workspaceId
    ? await addDocumentsToStore([text], {
        source: filename,
        context: contextLabel,
        docType: 'user_upload',
        workspaceId,
      })
    : 0;
  if (chunksCount > 0) {
    invalidateVectorStore();
  }

  // Save file copy (best-effort, non-critical). El reenvío por confirmación de
  // unidad no vuelve a copiar el archivo.
  if (!isUnitConfirmationReprocess) {
    try {
      if (!fs.existsSync(uploadsPath)) {
        fs.mkdirSync(uploadsPath, { recursive: true });
      }
      const safeName = `${Date.now()}_${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      fs.writeFileSync(path.join(uploadsPath, safeName), buffer);
    } catch {
      // Non-critical on Vercel's read-only filesystem
    }
  }

  // -----------------------------------------------------------------
  // Trial balance preprocessing — if the file looks like accounting
  // data (CSV/Excel with account codes), run arithmetic validation.
  //
  // El parseo es el MISMO que usa el servidor del informe
  // (`parseUploadedTrialBalanceText`, raw-data.ts): /api/financial-report/niif
  // re-deriva el preprocesado desde `rawData` y obtiene las mismas filas.
  // El informe de validacion se antepone SOLO a `extractedText` (chat/RAG);
  // `rawData` conserva el dato tabular limpio (ingesta-01).
  // -----------------------------------------------------------------
  let validationReport: string | undefined;
  let preprocessed: PreprocessedBalance | null = null;
  let detectedPeriods: string[] = [];
  const ingestWarnings: string[] = [];
  if (delArchivo.descartoDirectivas) {
    ingestWarnings.push(
      'El archivo traía líneas de confirmación de ingesta ([unidad-confirmada=…] / [vencimientos=…]) ' +
        'y se ignoraron: la unidad de las cifras y las excepciones de vencimiento se ' +
        'confirman en el formulario del informe.',
    );
  }
  if (delArchivo.descartoInforme) {
    ingestWarnings.push(
      'El archivo empezaba con un bloque de informe de validación ("# INFORME DE VALIDACION ' +
        'ARITMETICA … DATOS ORIGINALES:"); es texto derivado y se ignoró: se leyeron sólo los datos.',
    );
  }
  const ingestErrors: string[] = [];
  let unit: UploadUnitInfo | null = null;
  // Con la unidad confirmada, `rawData` lleva la directiva: /niif, Stage 0 y
  // /export re-derivan el balance desde este texto y leen la misma unidad.
  const dataText = unidadConfirmada ? escribirDirectivasIngesta(text, { unidadConfirmada }) : text;
  let extractedText = dataText;
  if (TABULAR_EXTENSIONS.has(ext)) {
    try {
      const parsed = parseUploadedTrialBalanceText(dataText);
      ingestWarnings.push(...parsed.warnings);
      unit = {
        declared: parsed.unidad.declarada?.unidad ?? null,
        declaredText: parsed.unidad.declarada?.texto ?? null,
        confirmed: parsed.unidad.confirmada,
        requiresConfirmation: parsed.unidad.declarada !== null && parsed.unidad.confirmada === null,
      };

      if (parsed.rows.length > 10) {
        // ingesta-09 (cross-dep W3-A): las columnas de saldo inicial/anterior
        // marcan su periodo como saldos de apertura (P&G comparativo N/D).
        const pp = preprocessTrialBalance(parsed.rows, { openingPeriods: parsed.openingPeriods });
        if (pp.auxiliaryCount > 0) {
          preprocessed = pp;
          validationReport = ingestWarnings.length > 0
            ? `${pp.validationReport}\n\n### Avisos de ingesta\n\n${ingestWarnings.map((w) => `- ${w}`).join('\n')}\n`
            : pp.validationReport;
          detectedPeriods = pp.periods.map((p) => p.period);
          // Prepend validation report so chat agents receive validated data
          extractedText = `${validationReport}\n\n---\n\nDATOS ORIGINALES:\n${dataText}`;
          // Invalidate workspace-balance tag so ERP sync consumers and
          // cached dashboard queries pick up the freshly uploaded balance.
          // 'default' profile: 5 min stale / 15 min revalidate (same as
          // invalidatePillarKpis — sufficient for manual upload cadence).
          revalidateTag('workspace-balance', 'default');
        }
      }
    } catch (err) {
      if (err instanceof TrialBalanceIngestError) {
        // Conflicto de hojas/periodos: no se elige una hoja en silencio.
        ingestErrors.push(...err.reasons);
      }
      // Otros fallos: non-critical, el texto crudo sigue disponible.
    }
  }

  // -----------------------------------------------------------------
  // Smart document classification — detect what case type this file
  // is best suited for so the frontend can auto-suggest the right flow.
  // Uses keyword heuristics (zero LLM) for instant detection.
  // -----------------------------------------------------------------
  const detectedCaseType = classifyDocument(extractedText, filename, ext);

  return {
    success: true,
    filename,
    chunks: chunksCount,
    extractedText,
    rawData: dataText,
    validationReport,
    detectedCaseType,
    isTrialBalance: !!validationReport,
    preprocessed,
    detectedPeriods,
    ingestWarnings,
    ingestErrors,
    unit,
    message: chunksCount > 0
      ? `Documento "${filename}" procesado en ${chunksCount} fragmentos e indexado.`
      : `Documento "${filename}" procesado exitosamente. Texto extraido disponible para consulta.`,
  };
}

/**
 * Deriva un nombre de archivo legible del pathname de una URL de Vercel Blob.
 * `addRandomSuffix: true` inserta un sufijo aleatorio antes de la extension
 * (e.g. `balance-Xa9Kp2.csv`). Intentamos quitarlo; si el patron no calza,
 * devolvemos el basename tal cual.
 */
function deriveFilenameFromBlobUrl(blobUrl: string): string {
  let pathname: string;
  try {
    pathname = new URL(blobUrl).pathname;
  } catch {
    return 'documento';
  }
  const base = decodeURIComponent(pathname.split('/').pop() ?? '') || 'documento';
  // Vercel Blob random suffix: `<name>-<22 chars alfanum>.<ext>`
  const stripped = base.replace(/-[A-Za-z0-9]{20,}(\.[^.]+)$/, '$1');
  return stripped || base;
}

export async function POST(req: Request) {
  // Validación REAL de sesión (fase 2): OCR con visión es facturable. Fase 1
  // (sin BETTER_AUTH_SECRET) es no-op y preserva el flujo anónimo.
  const gate = await requireAuthSession();
  if (!gate.ok) return gate.response;

  const { allowed, remaining, limit } = await checkRateLimit(getClientIp(req), 'upload');
  if (!allowed) {
    return NextResponse.json(
      { ok: false, error: 'rate_limited', message: 'Demasiadas subidas. Intenta de nuevo en 1 minuto.' },
      { status: 429, headers: { 'X-RateLimit-Limit': String(limit), 'X-RateLimit-Remaining': '0' } },
    );
  }

  try {
    const contentType = req.headers.get('content-type') ?? '';
    void remaining; // disponible para logs si se necesita

    // -----------------------------------------------------------------
    // Camino JSON (NUEVO, principal) — el cliente ya subio el archivo a
    // Vercel Blob y nos envia solo la URL. Descargamos el binario desde
    // Blob (no desde el body de la Function) — esto evita el 413 de
    // plataforma y habilita archivos hasta 100MB.
    // -----------------------------------------------------------------
    if (contentType.includes('application/json')) {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return NextResponse.json({ error: 'Cuerpo JSON invalido.' }, { status: 400 });
      }

      const parsed = blobUploadSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? 'Cuerpo de la solicitud invalido.' },
          { status: 400 },
        );
      }
      const { blobUrl, context, filename: bodyFilename } = parsed.data;
      // P4-a: confirmación de unidad (campo opcional fuera del esquema base).
      const unitField = leerCampoUnidad((body as { unitMultiplier?: unknown }).unitMultiplier);
      if (!unitField.ok) {
        return NextResponse.json({ error: unitField.error }, { status: 400 });
      }

      // Anti-SSRF: solo aceptamos URLs de Vercel Blob. El host debe terminar
      // en `.vercel-storage.com` (cubre tambien `.blob.vercel-storage.com`).
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(blobUrl);
      } catch {
        return NextResponse.json({ error: 'blobUrl no es una URL valida.' }, { status: 400 });
      }
      const host = parsedUrl.hostname.toLowerCase();
      const isVercelBlob =
        parsedUrl.protocol === 'https:' &&
        (host.endsWith('.vercel-storage.com') || host.endsWith('.blob.vercel-storage.com'));
      if (!isVercelBlob) {
        return NextResponse.json(
          { error: 'blobUrl debe apuntar a Vercel Blob (*.vercel-storage.com).' },
          { status: 400 },
        );
      }

      // Un blob bajo `u/<workspace>/` es de ese workspace (la misma regla con la
      // que /api/upload/blob-token firma la subida).
      const owner = /^\/u\/([^/]+)\//.exec(decodeURIComponent(parsedUrl.pathname))?.[1];
      if (owner && owner !== (await getOrCreateWorkspace()).id) {
        return NextResponse.json({ error: 'El archivo no existe.' }, { status: 404 });
      }

      // Resolver nombre de archivo y validar extension antes de descargar.
      const filename = (bodyFilename && bodyFilename.trim())
        ? bodyFilename.trim()
        : deriveFilenameFromBlobUrl(blobUrl);
      const ext = path.extname(filename).toLowerCase();
      if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
        return NextResponse.json({ error: 'Unsupported file type.' }, { status: 400 });
      }

      // Sanitizar la etiqueta de contexto.
      const contextParsed = uploadContextSchema.safeParse(context ?? 'Documento cargado por el usuario');
      const contextLabel = contextParsed.success ? contextParsed.data : 'Documento cargado por el usuario';

      // Descargar el binario desde Vercel Blob.
      let res: Response;
      try {
        // El destino ya se valido: una redireccion saldria de ese control.
        res = await fetch(blobUrl, { redirect: 'error' });
      } catch {
        return NextResponse.json(
          { error: 'No fue posible descargar el archivo desde Vercel Blob.' },
          { status: 400 },
        );
      }
      if (!res.ok) {
        return NextResponse.json(
          { error: `No fue posible descargar el archivo desde Vercel Blob (HTTP ${res.status}).` },
          { status: 400 },
        );
      }
      let buffer: Buffer;
      try {
        buffer = await readLimited(res, MAX_UPLOAD_SIZE);
      } catch (err) {
        if (!(err instanceof BodyTooLargeError)) throw err;
        return NextResponse.json(
          { error: 'Archivo demasiado grande. Máximo 100MB.' },
          { status: 400 },
        );
      }

      try {
        const result = await processDocument(buffer, filename, contextLabel, {
          unidadConfirmada: unitField.unidad,
        });
        // toJsonSafe: `preprocessed.controlTotals.cents` es BigInt — sin la
        // conversion, JSON.stringify lanza y todo balance real devolvia 500.
        return NextResponse.json(toJsonSafe(result));
      } catch (err) {
        if (err instanceof UploadError) {
          return NextResponse.json({ error: err.message }, { status: err.status });
        }
        throw err;
      }
    }

    // -----------------------------------------------------------------
    // Camino multipart/form-data (LEGADO) — se conserva intacto para
    // compatibilidad con archivos pequenos que aun suben por el body.
    // -----------------------------------------------------------------
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const rawContext = (formData.get('context') as string) || 'Documento cargado por el usuario';

    // Validate and sanitize context label
    const contextParsed = uploadContextSchema.safeParse(rawContext);
    const contextLabel = contextParsed.success ? contextParsed.data : 'Documento cargado por el usuario';

    if (!file) {
      return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
    }
    const unitField = leerCampoUnidad(formData.get('unitMultiplier'));
    if (!unitField.ok) {
      return NextResponse.json({ error: unitField.error }, { status: 400 });
    }

    // Validate extension before any processing
    const ext = path.extname(file.name).toLowerCase();
    if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
      return NextResponse.json({ error: 'Unsupported file type.' }, { status: 400 });
    }

    if (file.size > MAX_UPLOAD_SIZE) {
      return NextResponse.json({ error: 'File too large. Max 100MB.' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    try {
      const result = await processDocument(buffer, file.name, contextLabel, {
        unidadConfirmada: unitField.unidad,
      });
      return NextResponse.json(toJsonSafe(result));
    } catch (err) {
      if (err instanceof UploadError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      throw err;
    }
  } catch (error) {
    const unauth = workspaceAuthResponse(error);
    if (unauth) return unauth;
    console.error('[upload] Unhandled error:', error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: 'Internal server error processing file upload. Please try again or use a different file format.' },
      { status: 500 }
    );
  }
}
