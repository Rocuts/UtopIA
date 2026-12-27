import { afterEach, describe, expect, it, vi } from 'vitest';
import { bloqueTransicion2027 } from '../transicion-2027.fragment';
import { buildColombia2026Context } from '@/lib/agents/financial/prompts/colombia-2026-context';
import { buildTaxPrompt } from '@/lib/agents/prompts/tax-agent.prompt';
import { ARTICULOS_ET } from '@/lib/agents/financial/escudo-survival/normative/catalog/estatuto-tributario';
import { LEYES_REFORMAS } from '@/lib/agents/financial/escudo-survival/normative/catalog/leyes-reformas';

afterEach(() => vi.unstubAllEnvs());

describe('bloque de transición AG 2026 / AG 2027 para prompts', () => {
  it('separa los dos años y rotula la UVT 2027 como proyecto', () => {
    const b = bloqueTransicion2027('es');
    expect(b).toContain('Ley 2646 de 2026');
    expect(b).toMatch(/2026.*Arts\. 338 y 363 C\.P\./);
    expect(b).toMatch(/UVT 2027.*proyecto/);
    expect(b).toContain('$1.927.746');
    expect(b).toContain('Art. 241 E.T.');
    expect(b).toMatch(/N\/D/);
  });

  it('no lleva tarifas ni topes de la ley, que no están cotejados', () => {
    for (const lang of ['es', 'en'] as const) {
      expect(bloqueTransicion2027(lang)).not.toMatch(/38[.,]000|1[.,]180|630 UVT|1[.,]040|130[.,]000/);
    }
  });

  it('es compacto y estable (encabezado cacheable)', () => {
    expect(bloqueTransicion2027('es').length).toBeLessThan(2_600);
    expect(bloqueTransicion2027('es')).toBe(bloqueTransicion2027('es'));
  });

  it('con la UVT 2027 oficial deja de llamarla proyecto', () => {
    vi.stubEnv('UTOPIA_UVT_OFICIAL', '2027=55673|Resolución DIAN 000999 del 30-dic-2026');
    const b = bloqueTransicion2027('es');
    expect(b).toContain('Resolución DIAN 000999');
    expect(b).not.toMatch(/UVT 2027[^\n]*proyecto/);
  });

  it('viaja en el contexto financiero (ES y EN) y en el agente tributario', () => {
    expect(buildColombia2026Context('es')).toContain(bloqueTransicion2027('es'));
    expect(buildColombia2026Context('en')).toContain(bloqueTransicion2027('en'));
    expect(buildTaxPrompt('es', '', null)).toContain(bloqueTransicion2027('es'));
  });
});

describe('catálogo del motor normativo', () => {
  it('citar la Ley 2646 da advertencia (no bloqueo) y su resumen declara el estado de la fuente', () => {
    const ley = LEYES_REFORMAS.find((l) => l.id === 'LEY_2646_2026');
    expect(ley?.estado).toBe('MODIFICADO');
    expect(ley?.resumen).toMatch(/fuentes secundarias/);
  });

  it.each(['Art. 240 E.T.', 'Art. 241 E.T.', 'Art. 242 E.T.', 'Art. 383 E.T.', 'Art. 424 E.T.'])(
    '%s advierte el cambio de 2027 sin perder la regla de 2026',
    (cita) => {
      const a = ARTICULOS_ET.find((x) => x.cita === cita);
      expect(a?.resumen).toMatch(/2027.*Ley 2646 de 2026/);
      expect(a?.modificaciones.at(-1)?.norma).toBe('Ley 2646 de 2026');
    },
  );

  it('un artículo que la ley no toca queda igual', () => {
    const a = ARTICULOS_ET.find((x) => x.cita === 'Art. 26 E.T.');
    expect(JSON.stringify(a)).not.toContain('2646');
  });
});
