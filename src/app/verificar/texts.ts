// Textos de la página pública /verificar (es/en).

const es = {
  brand: '1+1',
  languageLabel: 'Idioma',
  title: 'Verificar un informe',
  intro:
    'Compruebe si un informe financiero corresponde a una versión emitida y firmada por la plataforma. No necesita una cuenta.',
  inputLabel: 'Código de verificación',
  inputHint:
    'Está en la sección de firma del PDF y en la hoja Resumen del Excel. También puede pegar el identificador y la huella SHA-256, o el contenido del archivo JSON de verificación.',
  fileLabel: 'O suba el archivo JSON de verificación',
  submit: 'Verificar',
  submitting: 'Verificando…',
  unrecognized:
    'No reconocemos ese texto. Pegue el código completo (8 grupos de 5 caracteres), el identificador con la huella, o el JSON de verificación.',
  fileTooLarge: 'El archivo es demasiado grande para ser un JSON de verificación.',
  rateLimited: 'Demasiadas consultas seguidas. Espere un minuto y vuelva a intentarlo.',
  unavailable: 'La verificación no está disponible en este momento. Este resultado no dice nada sobre el informe.',
  results: {
    valid: {
      title: 'Firma válida',
      body: 'La plataforma emitió esta versión del informe y su declaración no ha cambiado desde entonces.',
    },
    invalid: {
      title: 'No válido',
      body: 'Los datos no corresponden a ninguna versión emitida por la plataforma, o la firma no coincide con lo declarado. Revise que los copió completos; si persiste, no confíe en el documento y consulte a quien se lo entregó.',
    },
    unsigned: {
      title: 'Sin firma',
      body: 'La versión existe, pero la plataforma no la firmó. No hay una firma que comprobar.',
    },
    unknown_key: {
      title: 'Clave desconocida',
      body: 'La declaración dice estar firmada con una clave que la plataforma no publica. No podemos comprobarla: no la tome como válida.',
    },
  },
  draft: 'Esta versión es un BORRADOR: la firma acredita su origen, no que sea definitiva.',
  compareTitle: 'Falta un paso: compare la huella',
  compareBody:
    'La firma cubre la versión guardada por la plataforma, no el archivo que usted recibió. Compare esta huella con la impresa en el documento. Aun si coinciden, alguien pudo editar las cifras del archivo: si tiene dudas, pida al emisor una descarga nueva.',
  fields: {
    reportHash: 'Huella SHA-256',
    reportId: 'Versión del informe',
    period: 'Periodo',
    issuedAt: 'Fecha de emisión',
    status: 'Estado',
    contractVersion: 'Reglas aplicadas',
    kid: 'Clave de firma (kid)',
  },
  statuses: { sellado: 'Sellado', borrador: 'Borrador' },
  noPeriod: 'No declarado',
  issuedNote: 'hora de Colombia, según el reloj de la plataforma',
  retiredKey: 'clave retirada, aún publicada para verificar',
  download: 'Descargar JSON de verificación',
  downloadHint: 'Consérvelo junto al informe: permite verificar la firma sin conexión.',
  legalTitle: 'Qué acredita esta firma',
  legal: [
    'Es un sello de integridad: una firma electrónica de la plataforma emisora, en los términos del artículo 7 de la Ley 527 de 1999 y del Decreto 2364 de 2012.',
    'No es una firma digital certificada por una entidad de certificación (Ley 527 de 1999, artículos 28 y siguientes).',
    'No es la firma del representante legal ni del contador público que certifican los estados financieros (Ley 222 de 1995, artículo 37), ni la opinión del revisor fiscal (artículo 38).',
    'No dice que las cifras sean correctas ni que una autoridad las haya aceptado.',
  ],
  technical:
    'Firma híbrida Ed25519 y ML-DSA-65 (FIPS 204): se exigen las dos, para que siga siendo comprobable aunque una deje de ser segura.',
  keysLink: 'Claves públicas de verificación',
};

const en: typeof es = {
  brand: '1+1',
  languageLabel: 'Language',
  title: 'Verify a report',
  intro:
    'Check whether a financial report corresponds to a version issued and signed by the platform. No account needed.',
  inputLabel: 'Verification code',
  inputHint:
    'It is in the signature section of the PDF and in the Resumen sheet of the Excel file. You can also paste the identifier and the SHA-256 fingerprint, or the contents of the verification JSON file.',
  fileLabel: 'Or upload the verification JSON file',
  submit: 'Verify',
  submitting: 'Verifying…',
  unrecognized:
    'We do not recognize that text. Paste the full code (8 groups of 5 characters), the identifier with the fingerprint, or the verification JSON.',
  fileTooLarge: 'The file is too large to be a verification JSON.',
  rateLimited: 'Too many requests in a row. Wait a minute and try again.',
  unavailable: 'Verification is not available right now. This result says nothing about the report.',
  results: {
    valid: {
      title: 'Valid signature',
      body: 'The platform issued this version of the report and its declaration has not changed since.',
    },
    invalid: {
      title: 'Not valid',
      body: 'The data does not correspond to any version issued by the platform, or the signature does not match what is declared. Check that you copied it in full; if it persists, do not rely on the document and ask whoever gave it to you.',
    },
    unsigned: {
      title: 'Not signed',
      body: 'The version exists, but the platform did not sign it. There is no signature to check.',
    },
    unknown_key: {
      title: 'Unknown key',
      body: 'The declaration claims to be signed with a key the platform does not publish. We cannot check it: do not take it as valid.',
    },
  },
  draft: 'This version is a DRAFT: the signature proves its origin, not that it is final.',
  compareTitle: 'One step left: compare the fingerprint',
  compareBody:
    'The signature covers the version stored by the platform, not the file you received. Compare this fingerprint with the one printed in the document. Even if they match, someone may have edited the figures in the file: if in doubt, ask the issuer for a fresh download.',
  fields: {
    reportHash: 'SHA-256 fingerprint',
    reportId: 'Report version',
    period: 'Period',
    issuedAt: 'Issue date',
    status: 'Status',
    contractVersion: 'Rules applied',
    kid: 'Signing key (kid)',
  },
  statuses: { sellado: 'Sealed', borrador: 'Draft' },
  noPeriod: 'Not declared',
  issuedNote: 'Colombia time, per the platform clock',
  retiredKey: 'retired key, still published for verification',
  download: 'Download verification JSON',
  downloadHint: 'Keep it with the report: it allows the signature to be verified offline.',
  legalTitle: 'What this signature proves',
  legal: [
    'It is an integrity seal: an electronic signature of the issuing platform, under article 7 of Law 527 of 1999 and Decree 2364 of 2012 (Colombia).',
    'It is not a digital signature certified by a certification authority (Law 527 of 1999, articles 28 ff.).',
    'It is not the signature of the legal representative or the public accountant who certify the financial statements (Law 222 of 1995, article 37), nor the statutory auditor’s opinion (article 38).',
    'It does not say that the figures are correct or that any authority has accepted them.',
  ],
  technical:
    'Hybrid Ed25519 and ML-DSA-65 (FIPS 204) signature: both are required, so it remains verifiable even if one stops being secure.',
  keysLink: 'Public verification keys',
};

export const verificarTexts = { es, en };
