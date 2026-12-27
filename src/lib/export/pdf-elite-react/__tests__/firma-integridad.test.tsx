// La firma de integridad sobre el PDF RENDERIZADO: el código impreso se puede
// copiar tal cual y verificar, y la ausencia de firma se declara.
import React from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { Document, renderToBuffer } from '@react-pdf/renderer';
import { registerEditorialFonts } from '../fonts';
import { NormativeAppendix } from '../pages/NormativeAppendix';
import type { EditorialReport } from '../types';
import { appendPdfProvenance, type ArtifactProvenance } from '@/lib/reports/provenance-stamp';
import { verificationCode } from '@/lib/reports/signed-declaration';

const REPORT_ID = '0b9c7d1e-2f3a-4b5c-8d6e-7f8091a2b3c4';
const REPORT_HASH = '1f'.repeat(32);
const KID = '0123456789abcdef0123456789abcdef';
const CODE = verificationCode(REPORT_ID, REPORT_HASH);

function stamp(signed: boolean): ArtifactProvenance {
  return {
    kind: 'verified',
    provenance: {
      reportId: REPORT_ID,
      reportHash: REPORT_HASH,
      sourceHash: 'cd'.repeat(32),
      rawDataHash: 'ef'.repeat(32),
      contractVersion: 'informe-niif-2026-09-24.4',
      preprocessorVersion: 'tb-2026-09-24.4',
      createdAt: '2026-12-27T00:00:00.000Z',
      ...(signed
        ? {
            signature: {
              state: 'valid' as const,
              alg: 'Ed25519+ML-DSA-65',
              kid: KID,
              code: CODE,
              status: 'sellado' as const,
              verifyUrl: 'https://ejemplo.test/verificar',
            },
          }
        : {}),
    },
  };
}

async function render(signed: boolean): Promise<{ text: string; pages: number }> {
  const doc = appendPdfProvenance(
    {
      meta: { companyName: 'Demo SAS', nit: '900', fiscalPeriod: '2025', generatedAt: '2026-12-27', language: 'es', niifGroup: 2 },
      appendix: {},
    } as unknown as EditorialReport,
    stamp(signed),
    'es',
  );
  const buffer = await renderToBuffer(
    <Document>
      <NormativeAppendix doc={doc} />
    </Document>,
  );
  const { PDFParse } = await import('pdf-parse');
  const parsed = await new PDFParse({ data: new Uint8Array(buffer) }).getText();
  return { text: parsed.text.replace(/\s+/g, ' '), pages: parsed.total };
}

beforeAll(() => {
  registerEditorialFonts();
});

describe('PDF renderizado — firma de integridad', () => {
  it('imprime código, kid, algoritmo, URL y lo que la firma no es', async () => {
    const { text, pages } = await render(true);
    for (const s of [CODE, KID, 'Ed25519+ML-DSA-65', 'https://ejemplo.test/verificar', 'No es una firma digital certificada', 'revisor fiscal']) {
      expect(text).toContain(s);
    }
    // Cabe bajo la procedencia: el margen inferior no debe mandarla a otra página.
    expect(pages).toBe(1);
  });

  it('sin firma lo declara y no imprime código', async () => {
    const { text } = await render(false);
    expect(text).toContain('Este documento no lleva firma de la plataforma');
    expect(text).not.toContain('Código de verificación');
  });
});
