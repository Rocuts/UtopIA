// ─── CLI: verificar sin conexión la firma de integridad de un informe ───────
//
// Uso:
//   npx tsx scripts/verify-report-signature.ts <verificacion.json> --keys <claves.json> [--hash <sha256>] [--file <informe.pdf|xlsx>]
//
//   <verificacion.json>  JSON que descarga la página /verificar, de una versión
//                        o de un archivo (recibo de emisión)
//   --keys               copia de /.well-known/utopia-signing-keys.json, obtenida
//                        antes y por un canal de confianza
//   --hash               huella SHA-256 impresa en el documento: exige que sea
//                        la firmada
//   --file               con un recibo: exige que ese archivo sea, byte por
//                        byte, el emitido
//
// No usa la red ni variables de entorno. Salida: 0 válida · 1 no válida ·
// 2 clave desconocida · 64 uso incorrecto.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { decodePublicKey, type PublishedKey } from '@/lib/security/pqc/hybrid-signature';
import { checkSignedFileReceipt, parseSignedFileReceipt } from '@/lib/reports/file-receipt';
import { checkSignedDeclaration, parseSignedDeclaration } from '@/lib/reports/signed-declaration';

function usage(message: string): never {
  console.error(`✖ ${message}`);
  console.error('Uso: npx tsx scripts/verify-report-signature.ts <verificacion.json> --keys <claves.json> [--hash <sha256>] [--file <informe.pdf|xlsx>]');
  process.exit(64);
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return usage(`No se pudo leer JSON de ${path}`);
  }
}

function readKeys(path: string): PublishedKey[] {
  const list = (readJson(path) as { keys?: unknown } | null)?.keys;
  if (!Array.isArray(list)) usage('El archivo de claves no tiene la lista "keys"');
  return (list as Array<Record<string, unknown> | null>).map((k, i) => {
    // El kid se recalcula de las claves: el del archivo no se da por bueno.
    const key = decodePublicKey(`${k?.ed25519}.${k?.mlDsa65}`);
    if (!key || key.kid !== k?.kid) return usage(`La clave ${i + 1} del archivo no es válida`);
    return { ...key, status: k.status === 'retired' ? 'retired' : 'active' };
  });
}

const args = process.argv.slice(2);
const options: Record<string, string> = {};
const files: string[] = [];
for (let i = 0; i < args.length; i++) {
  if (['--keys', '--hash', '--file'].includes(args[i])) {
    const value = args[i + 1];
    if (!value) usage(`Falta el valor de ${args[i]}`);
    options[args[i].slice(2)] = value;
    i++;
  } else if (args[i].startsWith('--')) usage(`Opción desconocida: ${args[i]}`);
  else files.push(args[i]);
}
if (files.length !== 1) usage('Indique un archivo de verificación');
if (!options.keys) usage('Falta --keys');

const keys = readKeys(options.keys);
const document = readJson(files[0]);
const version = parseSignedDeclaration(document);
const receipt = parseSignedFileReceipt(document);
const signed = version ?? receipt;
if (!signed) {
  console.error('✖ NO VÁLIDA: el archivo no es una declaración firmada bien formada.');
  process.exit(1);
}
if (options.file && !receipt) usage('--file exige el recibo de un archivo; este JSON es el de una versión');
const check = receipt ? checkSignedFileReceipt(receipt, keys) : checkSignedDeclaration(version!, keys);
if (check.result === 'unknown_key') {
  console.error(`✖ CLAVE DESCONOCIDA: ${signed.signature.kid} no está en el archivo de claves.`);
  process.exit(2);
}
if (check.result === 'invalid') {
  console.error('✖ NO VÁLIDA: al menos una de las dos firmas no corresponde a la declaración.');
  process.exit(1);
}
const d = signed.declaration;
if (options.hash && options.hash.trim().toLowerCase() !== d.reportHash) {
  console.error('✖ NO CORRESPONDE: la firma es auténtica, pero de un informe con otra huella.');
  console.error(`  Huella firmada: ${d.reportHash}`);
  process.exit(1);
}
if (options.file && receipt) {
  let bytes: Buffer;
  try {
    bytes = readFileSync(options.file);
  } catch {
    usage(`No se pudo leer ${options.file}`);
  }
  if (createHash('sha256').update(bytes).digest('hex') !== receipt.declaration.fileSha256) {
    console.error('✖ EL ARCHIVO NO COINCIDE: el recibo es auténtico, pero éste es otro archivo o se modificó.');
    process.exit(1);
  }
}
console.log(
  options.file
    ? '✔ ARCHIVO IDÉNTICO AL EMITIDO (firmas Ed25519 y ML-DSA-65 válidas)'
    : '✔ FIRMA VÁLIDA (Ed25519 y ML-DSA-65)',
);
console.log(`  Versión:   ${d.reportId}`);
console.log(`  Huella:    ${d.reportHash}`);
if (version) console.log(`  Periodo:   ${version.declaration.period ?? 'N/D'}`);
if (receipt) {
  const f = receipt.declaration;
  console.log(`  Archivo:   ${f.fileFormat}, ${f.fileSize} bytes, SHA-256 ${f.fileSha256}`);
}
console.log(`  Emisión:   ${d.issuedAt} (reloj del emisor)`);
console.log(`  Estado:    ${d.status.toUpperCase()}`);
console.log(`  Contrato:  ${d.contractVersion}`);
console.log(`  Clave:     ${signed.signature.kid} (${check.key.status === 'retired' ? 'retirada' : 'activa'})`);
if (version) console.log('  Acredita la versión, no el archivo recibido.');
if (version && !options.hash) console.log('  Compare la huella con la impresa en el documento (o use --hash).');
if (receipt && !options.file) console.log('  No se ha comprobado ningún archivo: use --file.');
