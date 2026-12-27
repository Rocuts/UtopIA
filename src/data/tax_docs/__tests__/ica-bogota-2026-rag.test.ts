import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { MUNICIPAL_2026 } from '@/data/calendars/municipal-2026';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

describe('corpus: ICA bimestral de Bogotá 2026', () => {
  it('coincide con src/data/calendars/municipal-2026.ts', () => {
    const md = readFileSync(join(process.cwd(), 'src/data/tax_docs/calendario_municipal_2026.md'), 'utf8');
    const bogota = md.slice(md.indexOf('### Bogotá D.C.'), md.indexOf('#### ICA Anual', md.indexOf('### Bogotá D.C.')));
    const fechas = MUNICIPAL_2026.find((c) => c.city === 'Bogotá')!
      .deadlines.filter((d) => d.obligation === 'ICA Bimestral')
      .map((d) => d.dueDate);
    expect(fechas).toHaveLength(6);
    for (const f of fechas) {
      const [a, m, d] = f.split('-').map(Number);
      expect(bogota).toContain(`| ${MESES[m - 1]} ${d}, ${a} |`);
    }
  });
});
