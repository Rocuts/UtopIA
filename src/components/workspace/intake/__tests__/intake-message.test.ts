// Los asistentes descartaban lo escrito y abrían un chat vacío. Aquí se fija lo
// que llega al chat: los datos, sin inventar los que faltan, y con el NIT en el
// formato que el servidor sabe ocultar y usar para los vencimientos.
import { describe, expect, it } from 'vitest';
import { extractNITContext, redactPII } from '@/lib/security/pii-filter';
import { chatMessageSchema } from '@/lib/validation/schemas';
import type { DianDefenseIntake, DueDiligenceIntake } from '@/types/platform';
import { buildIntakeMessage, type ChatIntake, type GenericChatCaseType } from '../intakeMessage';
import { toChatDocument } from '../useDocumentExtraction';

const DIAN: DianDefenseIntake = {
  caseType: 'dian_defense',
  actType: 'requerimiento_especial',
  taxes: ['iva', 'renta'],
  periodStart: '2025-01',
  periodEnd: '2025-12',
  disputedAmount: 3500000000,
  responseDeadline: '2027-02-15',
  expedienteNumber: '2024-00001234',
};

const DUE: DueDiligenceIntake = {
  caseType: 'due_diligence',
  purpose: 'venta',
  companyName: 'Empresa Ejemplo S.A.S.',
  nit: '900.123.456-7',
  periodStart: '2025-01',
  periodEnd: '2025-12',
  entityType: 'SAS',
  niifGroup: 2,
};

const generico = (caseType: GenericChatCaseType): ChatIntake => ({
  caseType,
  company: { name: 'Empresa Ejemplo S.A.S.', nit: '900.123.456-7', entityType: 'SAS', sector: '', city: 'Cali' },
  period: '2025',
  specialInstructions: 'Comparar con el sector.',
});

describe('buildIntakeMessage', () => {
  it('lleva los datos del caso DIAN y sobreviven al filtro de datos personales', () => {
    const enviado = redactPII(buildIntakeMessage(DIAN, 'es'));
    for (const dato of [
      'Requerimiento Especial',
      'IVA, Renta',
      '2025-01 – 2025-12',
      '$3.500.000.000 COP',
      '2027-02-15',
      '2024-00001234',
    ]) {
      expect(enviado).toContain(dato);
    }
  });

  it('declara lo que falta en vez de volverlo cero', () => {
    const sinMonto = buildIntakeMessage(
      { ...DIAN, disputedAmount: undefined, expedienteNumber: '' },
      'es',
    );
    expect(sinMonto).toContain('Monto en Disputa: No indicado');
    expect(sinMonto).toContain('Expediente: No indicado');
    expect(buildIntakeMessage({ ...DIAN, disputedAmount: 0 }, 'es')).toContain('Monto en Disputa: $0 COP');
  });

  it('el servidor oculta el NIT y conserva el dígito para los vencimientos', () => {
    const mensaje = buildIntakeMessage(DUE, 'es');
    expect(extractNITContext(mensaje)).toMatchObject({ lastDigit: 6, checkDigit: 7 });
    expect(redactPII(mensaje)).not.toMatch(/900\.?123\.?456/);
    expect(redactPII(mensaje)).toContain('Venta de empresa');
  });

  it('la pregunta de inteligencia financiera llega al chat', () => {
    const mensaje = buildIntakeMessage(
      { caseType: 'financial_intel', analyses: ['cash_flow', 'breakeven'], period: '2025', specificQuestion: '¿Cuánto debo vender?' },
      'es',
    );
    expect(mensaje).toContain('Flujo de Caja, Punto de Equilibrio');
    expect(mensaje).toContain('¿Cuánto debo vender?');
  });

  it('el radicado sólo se menciona si la solicitud ya se presentó', () => {
    const base = { caseType: 'tax_refund' as const, taxType: 'iva' as const, period: '2025' };
    expect(buildIntakeMessage({ ...base, alreadyFiled: true, filingNumber: '202400123456' }, 'es')).toContain('202400123456');
    expect(buildIntakeMessage({ ...base, alreadyFiled: false }, 'es')).not.toContain('Radicado:');
  });

  it.each([
    'tax_planning',
    'transfer_pricing',
    'business_valuation',
    'fiscal_audit_opinion',
    'tax_reconciliation',
    'feasibility_study',
  ] as const)('el asistente genérico %s envía empresa, periodo e instrucciones en ambos idiomas', (caseType) => {
    for (const language of ['es', 'en'] as const) {
      const mensaje = buildIntakeMessage(generico(caseType), language);
      expect(mensaje).toContain('Empresa Ejemplo S.A.S.');
      expect(mensaje).toContain('2025');
      expect(mensaje).toContain('Comparar con el sector.');
      expect(mensaje).not.toContain('undefined');
    }
  });

  it('un texto libre enorme se recorta con aviso y el servidor lo acepta', () => {
    const mensaje = buildIntakeMessage({ ...DIAN, additionalContext: 'x'.repeat(20_000) }, 'es');
    expect(mensaje).toContain('[texto recortado]');
    expect(chatMessageSchema.safeParse({ role: 'user', content: mensaje }).success).toBe(true);
  });
});

describe('toChatDocument', () => {
  it('conserva el texto completo y no crea un documento sin texto', () => {
    const file = { name: 'acto.pdf', size: 10 };
    expect(toChatDocument(file, { extractedText: 'TEXTO DEL ACTO', chunks: 3 })).toMatchObject({
      filename: 'acto.pdf',
      chunks: 3,
      extractedText: 'TEXTO DEL ACTO',
    });
    expect(toChatDocument(file, { extractedText: '  ', chunks: 0 })).toBeNull();
  });
});
