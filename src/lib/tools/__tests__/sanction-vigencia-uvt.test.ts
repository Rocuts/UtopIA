// Año de la UVT en las sanciones: la mínima (Art. 639 E.T.) y los topes en UVT
// (Arts. 641 y 642) se expresan con la UVT del año en que se liquida la
// sanción. En 2027 no se puede seguir usando la de 2026: sin UVT oficial, N/D.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { calculateSanction, SanctionInputError } from '../sanction-calculator';

const DIC_2026 = new Date('2026-12-31T21:00:00-05:00');
const ENE_2027 = new Date('2027-01-15T12:00:00-05:00');
const conUvt2027 = () =>
  vi.stubEnv('UTOPIA_UVT_OFICIAL', '2027=55673|Resolución DIAN 000999 del 30-dic-2026');

afterEach(() => vi.unstubAllEnvs());

describe('UVT de la sanción según la fecha de liquidación (hora Colombia)', () => {
  it('31-dic-2026 21:00: mínima $524.000 y tope de 2.500 UVT $130.935.000', () => {
    const r = calculateSanction({ type: 'extemporaneidad', taxDue: 100_000 }, { hoy: DIC_2026 });
    expect(r.amount).toBe(524_000);
    expect(r.details).toMatchObject({
      minSanction: 524_000,
      tope2500Uvt: 130_935_000,
      uvtAplicada: 52_374,
      anioUvt: 2026,
    });
    expect(r.recommendations.join(' ')).toContain('2.500 UVT ($130.935.000 en 2026)');
  });

  it.each([
    { type: 'extemporaneidad', taxDue: 100_000 },
    { type: 'extemporaneidad_post_emplazamiento', taxDue: 100_000 },
    { type: 'correccion', difference: 1_000_000 },
    { type: 'inexactitud', difference: 1_000_000 },
  ] as const)('2027 sin UVT oficial: $type es N/D con motivo, no la cifra de 2026', (input) => {
    const run = () => calculateSanction(input, { hoy: ENE_2027 });
    expect(run).toThrow(SanctionInputError);
    expect(run).toThrow(/N\/D/);
    expect(run).toThrow(/UVT 2027/);
  });

  it('con la UVT 2027 oficial aplica su mínima y sus topes', () => {
    conUvt2027();
    const min = calculateSanction({ type: 'inexactitud', difference: 1_000 }, { hoy: ENE_2027 });
    expect(min.amount).toBe(557_000); // 10 × 55.673 = 556.730 → Art. 868
    const tope = calculateSanction(
      { type: 'extemporaneidad', grossIncome: 90_000_000_000, delayMonths: 12 },
      { hoy: ENE_2027 },
    );
    expect(tope.amount).toBe(139_183_000); // 2.500 × 55.673 = 139.182.500 → Art. 868
    expect(tope.recommendations.join(' ')).toContain('$139.183.000 en 2027');
  });

  it('lo que no depende de la UVT sigue disponible en 2027', () => {
    expect(
      calculateSanction(
        { type: 'correccion', difference: 1_000_000, correccionStage: 'antes_vencimiento' },
        { hoy: ENE_2027 },
      ).amount,
    ).toBe(0);
    expect(
      calculateSanction(
        { type: 'intereses_moratorios', principal: 100_000_000, days: 30, annualRate: 27 },
        { hoy: ENE_2027 },
      ).amount,
    ).toBe(2_219_000);
  });
});

describe('alivio temporal de la Ley 2646 de 2026', () => {
  const texto = (hoy: Date) =>
    calculateSanction({ type: 'extemporaneidad', taxDue: 100_000_000 }, { hoy }).recommendations.join(' ');

  it('se menciona sin aplicarlo mientras está abierto', () => {
    const r = calculateSanction({ type: 'extemporaneidad', taxDue: 100_000_000 }, { hoy: DIC_2026 });
    expect(r.amount).toBe(5_000_000);
    expect(texto(DIC_2026)).toMatch(/Ley 2646 de 2026/);
    expect(texto(DIC_2026)).toMatch(/no lo incluye/);
  });

  it('no aparece antes de la sanción de la ley', () => {
    expect(texto(new Date('2026-08-20T12:00:00-05:00'))).not.toMatch(/2646/);
  });
});
