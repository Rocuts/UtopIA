import { afterEach, describe, expect, it, vi } from 'vitest';
import { aniosTabulados, exigirParametro, parametroAnual, valorParaLiquidar } from '../parametros-anuales';

afterEach(() => vi.unstubAllEnvs());

describe('parámetros normativos por año', () => {
  it('conserva las cifras oficiales de 2026', () => {
    expect(exigirParametro('UVT', 2026)).toBe(52_374);
    expect(exigirParametro('SMMLV', 2026)).toBe(1_750_905);
    expect(exigirParametro('AUXILIO_TRANSPORTE', 2026)).toBe(249_095);
  });

  it('SMMLV y auxilio 2027 están expedidos y suman $2.222.000', () => {
    expect(exigirParametro('SMMLV', 2027) + exigirParametro('AUXILIO_TRANSPORTE', 2027)).toBe(2_222_000);
    expect(parametroAnual('SMMLV', 2027)?.verificacion).toBe('secundaria');
  });

  it('la UVT 2027 en proyecto se puede mostrar pero no liquidar', () => {
    expect(parametroAnual('UVT', 2027)).toMatchObject({ valorCop: 55_673, estado: 'proyecto' });
    expect(valorParaLiquidar('UVT', 2027)).toBeNull();
    expect(() => exigirParametro('UVT', 2027)).toThrow(/proyecto/);
  });

  it('el operador activa la UVT 2027 con su norma', () => {
    vi.stubEnv('UTOPIA_UVT_OFICIAL', '2027=55673|Resolución DIAN 000999 del 30-dic-2026');
    expect(exigirParametro('UVT', 2027)).toBe(55_673);
    expect(parametroAnual('UVT', 2027)?.norma).toContain('000999');
  });

  it.each(['2027=55673', '2027=|norma', '2027=55673|', 'basura', '2028=60000|x'])(
    'ignora la entrada inválida o de otro año %s',
    (v) => {
      vi.stubEnv('UTOPIA_UVT_OFICIAL', v);
      expect(valorParaLiquidar('UVT', 2027)).toBeNull();
    },
  );

  it('el operador no puede reemplazar una UVT ya expedida', () => {
    vi.stubEnv('UTOPIA_UVT_OFICIAL', '2026=99999|otra');
    expect(exigirParametro('UVT', 2026)).toBe(52_374);
  });

  it('un año sin tabular es N/D, nunca el último conocido', () => {
    expect(parametroAnual('UVT', 2028)).toBeNull();
    expect(() => exigirParametro('SMMLV', 2028)).toThrow(/2028/);
    expect(aniosTabulados('UVT').at(-1)).toBe(2027);
  });
});
