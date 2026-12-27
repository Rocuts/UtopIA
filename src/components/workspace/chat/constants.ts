export const INITIAL_MSG: Record<string, Record<string, string>> = {
  general: {
    es: 'Escriba su consulta sobre contabilidad, NIIF, impuestos o finanzas en Colombia. También puede adjuntar un balance, un extracto, una factura o un acto de la DIAN en PDF, Excel, Word o imagen, y preguntar por su contenido.',
    en: 'Write your question about accounting, IFRS, taxes or finance in Colombia. You can also attach a trial balance, a bank statement, an invoice or a DIAN notice in PDF, Excel, Word or image, and ask about its contents.',
  },
  default: {
    es: 'Escriba su consulta sobre este caso. Puede adjuntar los documentos de soporte y preguntar por su contenido.',
    en: 'Write your question about this case. You can attach the supporting documents and ask about their contents.',
  },
};

// Consultas de ejemplo por caso; se muestran sólo antes de la primera.
export const STARTER_PROMPTS: Record<string, Record<'es' | 'en', string[]>> = {
  'dian-defense': {
    es: [
      'Recibí un requerimiento especial, ¿cómo respondo?',
      'Calcule la sanción del Art. 641 por 3 meses de extemporaneidad',
      '¿Cuáles son mis recursos frente a una liquidación oficial?',
      'Plazo para responder un pliego de cargos',
    ],
    en: [
      'I received a special DIAN requirement, how do I respond?',
      'Calculate the Art. 641 sanction for 3 months of late filing',
      'What remedies do I have against an official liquidation?',
      'Deadline to respond to a statement of charges',
    ],
  },
  'tax-refund': {
    es: [
      'Requisitos para devolución de IVA',
      'Diferencia entre devolución y compensación',
      '¿Qué documentos soporte necesito?',
      'Plazos DIAN para responder la solicitud',
    ],
    en: [
      'Requirements for VAT refund',
      'Difference between refund and offset',
      'What supporting documents do I need?',
      'DIAN deadlines to respond to the request',
    ],
  },
  'due-diligence': {
    es: [
      'Indicadores que debo revisar antes de comprar una empresa',
      '¿Qué contingencias tributarias debo revisar?',
      'Análisis de razones financieras bajo NIIF',
      'Señales de alerta en la contabilidad de una pyme',
    ],
    en: [
      'Key indicators for financial due diligence',
      'Which tax contingencies should I review?',
      'Financial ratio analysis under IFRS',
      'Accounting warning signs in an SME',
    ],
  },
  'financial-intelligence': {
    es: [
      'Calcule el costo de capital (WACC) de una empresa de comercio al detal',
      'Estructura de costos de un restaurante',
      'Punto de equilibrio con estos datos',
      'Proyección de flujo de caja a 3 años',
    ],
    en: [
      'Calculate WACC for a retail company',
      'Cost structure of a restaurant',
      'Break-even point with these figures',
      '3-year cash flow projection',
    ],
  },
  default: {
    es: [
      '¿Cuándo debo declarar renta este año?',
      'Diferencia entre responsable y no responsable de IVA',
      '¿Cómo calculo una sanción por extemporaneidad?',
      'Explique el principio de causación bajo NIIF',
    ],
    en: [
      'When must I file income tax this year?',
      'Difference between VAT-liable and non-VAT-liable',
      'How do I calculate a late-filing sanction?',
      'Explain the accrual principle under IFRS',
    ],
  },
};
