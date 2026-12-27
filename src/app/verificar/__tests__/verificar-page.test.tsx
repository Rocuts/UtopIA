import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SignedReportDeclaration } from '@/lib/reports/signed-declaration';

const lang = vi.hoisted(() => ({ value: 'es' as 'es' | 'en' }));
vi.mock('@/context/LanguageContext', () => ({
  useLanguage: () => ({ language: lang.value, setLanguage: () => {} }),
}));

import { VerifyReport, VerifyResult } from '../VerifyReport';
import { buildVerifyRequest } from '../verify-request';

const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const HASH = 'ab'.repeat(32);
const CODE = 'ABCDE-FGH12-34567-89ABC-DEFGH-JKMNP-QRSTV-WXYZ0';
const DOC: SignedReportDeclaration = {
  declaration: {
    format: 'utopia.firma-informe.v1',
    reportId: ID,
    reportHash: HASH,
    contractVersion: 'c.1',
    period: '2025',
    issuedAt: '2026-12-27T03:00:00.000Z',
    status: 'borrador',
  },
  signature: { alg: 'Ed25519+ML-DSA-65', kid: '0'.repeat(32), ed25519: 'x', mlDsa65: 'y' },
};

describe('texto pegado → consulta', () => {
  it.each([
    [CODE, { code: CODE }],
    [`Código de verificación: ${CODE}`, { code: CODE }],
    [`${CODE.slice(0, 24)}\n${CODE.slice(24).toLowerCase()}`, { code: CODE }],
    [CODE.replace(/-/g, ''), { code: CODE.replace(/-/g, '') }],
    [`Versión ${ID.toUpperCase()} huella ${HASH}`, { reportId: ID, reportHash: HASH }],
    [JSON.stringify(DOC), DOC],
  ])('%s', (text, expected) => {
    expect(buildVerifyRequest(text)).toEqual(expected);
  });

  it.each(['', 'hola', ID, HASH, '{', '{}', '{"declaration":{}}'])('no reconoce %j', (text) => {
    expect(buildVerifyRequest(text)).toBeNull();
  });
});

describe('página /verificar', () => {
  it.each(['es', 'en'] as const)('%s: campos con etiqueta, región viva y naturaleza jurídica', (l) => {
    lang.value = l;
    const html = renderToStaticMarkup(<VerifyReport />);
    for (const tag of ['textarea', 'input']) {
      const id = html.match(new RegExp(`<${tag}[^>]* id="([^"]+)"|<${tag} id="([^"]+)"`));
      const value = id?.[1] ?? id?.[2];
      expect(value).toBeTruthy();
      expect(html).toContain(`for="${value}"`);
    }
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain(l === 'es' ? 'No es una firma digital certificada' : 'It is not a digital signature certified');
    expect(html).toContain(l === 'es' ? 'artículo 37' : 'article 37');
    expect(html).not.toMatch(/(?<!placeholder:)\btext-n-[1-4]00\b/);
  });

  it('un resultado válido muestra la huella, el aviso de comparar y el estado BORRADOR', () => {
    const html = renderToStaticMarkup(
      <VerifyResult outcome={{ kind: 'valid', document: DOC, keyStatus: 'retired' }} language="es" />,
    );
    expect(html).toContain('Firma válida');
    expect(html).toContain(HASH);
    expect(html).toContain('compare la huella');
    expect(html).toContain('BORRADOR');
    expect(html).toContain('clave retirada');
    // 03:00 UTC del 27 es el 26 en Colombia.
    expect(html).toContain('26 de diciembre de 2026');
  });

  it.each([
    ['invalid', 'No válido'],
    ['unsigned', 'Sin firma'],
    ['unknown_key', 'Clave desconocida'],
  ] as const)('%s no se presenta como válido', (kind, title) => {
    const html = renderToStaticMarkup(<VerifyResult outcome={{ kind }} language="es" />);
    expect(html).toContain(title);
    expect(html).not.toContain('Firma válida');
  });
});
