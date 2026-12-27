// ---------------------------------------------------------------------------
// Textos de la firma de integridad impresos en PDF, Excel y HTML
// ---------------------------------------------------------------------------
// Redacción legal deliberada: es un sello de integridad, firma electrónica de
// la plataforma emisora (Ley 527 de 1999, art. 7; Decreto 2364 de 2012). No es
// la firma digital certificada de la Ley 527 (arts. 28 y ss.) ni la
// certificación del representante legal y el contador (Ley 222 de 1995, art.
// 37) ni el dictamen del revisor fiscal (art. 38).
// ---------------------------------------------------------------------------

const es = {
  signedTitle: 'FIRMA ELECTRÓNICA DE INTEGRIDAD DE LA PLATAFORMA',
  unknownKeyTitle: 'FIRMA DE INTEGRIDAD NO VERIFICABLE',
  unknownKeyBody:
    'La versión lleva una firma hecha con una clave que hoy no está entre las publicadas por la plataforma: no se pudo comprobar.',
  unsignedTitle: 'SIN FIRMA ELECTRÓNICA DE INTEGRIDAD',
  unsignedBody:
    'Este documento no lleva firma de la plataforma: un tercero no puede comprobar por este medio que corresponda a una versión emitida.',
  draftStatus: 'Estado firmado de la versión: BORRADOR. La firma acredita su origen, no que sea definitiva.',
  codeLine: 'Código de verificación: {code}',
  keyLine: 'Clave (kid): {kid} · Algoritmo: {alg} (híbrido, FIPS 204)',
  urlLine: 'Verificar en: {url}',
  contentLimit:
    'El código acredita la versión guardada por la plataforma, no este archivo: alguien pudo editarlo. Para comprobar el PDF o el Excel recibido, selecciónelo en esa página (no se sube): debe figurar como idéntico al emitido. Si no coincide, pida al emisor una descarga nueva.',
  fileNotRegistered:
    'La descarga se completó, pero no se pudo registrar la huella del archivo: un tercero no podrá comprobarlo en /verificar. Descárguelo de nuevo si lo va a entregar.',
  legalNature:
    'Es un sello de integridad del emisor (Ley 527 de 1999, art. 7; Decreto 2364 de 2012). No es una firma digital certificada por una entidad de certificación (Ley 527 de 1999, arts. 28 y ss.), ni la firma del representante legal, del contador o del revisor fiscal (Ley 222 de 1995, arts. 37 y 38).',
};

const en: typeof es = {
  signedTitle: 'PLATFORM ELECTRONIC INTEGRITY SIGNATURE',
  unknownKeyTitle: 'INTEGRITY SIGNATURE CANNOT BE VERIFIED',
  unknownKeyBody:
    'This version carries a signature made with a key that is not currently among those published by the platform: it could not be checked.',
  unsignedTitle: 'NO ELECTRONIC INTEGRITY SIGNATURE',
  unsignedBody:
    'This document carries no platform signature: a third party cannot use this means to check that it corresponds to an issued version.',
  draftStatus: 'Signed status of the version: DRAFT. The signature proves its origin, not that it is final.',
  codeLine: 'Verification code: {code}',
  keyLine: 'Key (kid): {kid} · Algorithm: {alg} (hybrid, FIPS 204)',
  urlLine: 'Verify at: {url}',
  contentLimit:
    'The code proves the version stored by the platform, not this file: someone may have edited it. To check the PDF or Excel file you received, select it on that page (it is not uploaded): it must show as identical to the one issued. If it does not match, ask the issuer for a fresh download.',
  fileNotRegistered:
    'The download completed, but the file fingerprint could not be registered: a third party will not be able to check it at /verificar. Download it again if you are going to hand it over.',
  legalNature:
    'It is an issuer integrity seal (Law 527 of 1999, art. 7; Decree 2364 of 2012). It is not a digital signature certified by a certification authority (Law 527 of 1999, arts. 28 ff.), nor the signature of the legal representative, the accountant or the statutory auditor (Law 222 of 1995, arts. 37 and 38).',
};

export const signatureTexts = { es, en };

/** Cabecera con la que /export dice si la huella del archivo quedó registrada. Ausente sin firma. */
export const FILE_RECEIPT_HEADER = 'X-Report-File-Receipt';

/** Aviso tras una descarga cuyo archivo no quedó registrado; null si no hay nada que avisar. */
export function fileReceiptNotice(headers: Headers, language: 'es' | 'en'): string | null {
  return headers.get(FILE_RECEIPT_HEADER) === 'unavailable' ? signatureTexts[language].fileNotRegistered : null;
}
