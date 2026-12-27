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
    'La firma cubre la versión guardada por la plataforma, no este archivo: al verificar, compare la huella SHA-256 que se muestra con la impresa aquí. Si duda de las cifras, pida al emisor una descarga nueva del informe.',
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
    'The signature covers the version stored by the platform, not this file: when verifying, compare the SHA-256 fingerprint shown with the one printed here. If you doubt the figures, ask the issuer for a fresh download of the report.',
  legalNature:
    'It is an issuer integrity seal (Law 527 of 1999, art. 7; Decree 2364 of 2012). It is not a digital signature certified by a certification authority (Law 527 of 1999, arts. 28 ff.), nor the signature of the legal representative, the accountant or the statutory auditor (Law 222 of 1995, arts. 37 and 38).',
};

export const signatureTexts = { es, en };
