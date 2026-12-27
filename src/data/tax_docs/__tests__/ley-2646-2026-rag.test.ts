// El chat cita el corpus textualmente: la síntesis de la Ley 2646 de 2026 debe
// declarar que no es el texto oficial y no presentar como cierto lo dudoso.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const t = readFileSync(join(__dirname, '..', 'ley_2646_2026_rescate_economico.md'), 'utf-8');

describe('ley_2646_2026_rescate_economico.md', () => {
  it('se declara síntesis secundaria pendiente de cotejo, en el título y en las secciones con cifras', () => {
    expect(t).toMatch(/SÍNTESIS DE FUENTES SECUNDARIAS, PENDIENTE DE COTEJO CON EL DIARIO OFICIAL/);
    expect(t).toMatch(/^status: sintesis_pendiente_de_cotejo$/m);
    expect(t.match(/^## .*pendiente de cotejo\)$/gm)?.length).toBeGreaterThanOrEqual(2);
  });

  it('dice que el año gravable 2026 no cambia y que la UVT 2027 es un proyecto', () => {
    expect(t).toMatch(/Año gravable 2026 \(se declara en 2027\): NO cambia/);
    expect(t).toMatch(/UVT 2027:\*\* \$55\.673 aparece sólo en un proyecto/);
  });
});
