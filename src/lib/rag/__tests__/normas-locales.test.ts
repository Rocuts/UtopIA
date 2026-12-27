import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buscarNormas } from '../normas-locales';

let carpeta: string;

const encabezado = (campos: Record<string, string>) =>
  ['---', ...Object.entries(campos).map(([k, v]) => `${k}: "${v}"`), '---', ''].join('\n');

beforeAll(() => {
  carpeta = mkdtempSync(path.join(tmpdir(), 'normas-'));
  writeFileSync(
    path.join(carpeta, 'estatuto_tributario_completo.md'),
    `${encabezado({ title: 'Estatuto Tributario', type: 'estatuto', entity: 'congreso', year: '1989' })}
ARTÍCULO 1. ORIGEN DE LA OBLIGACIÓN. La obligación tributaria nace del hecho generador.
ARTÍCULO 2. TARIFA DE LOS ALFAJORES. La tarifa vigente de los alfajores es del 35%.
Notas del Editor
La ley posterior transcribe a continuación:
'ARTÍCULO 2. TARIFA DE LOS ALFAJORES. La tarifa transitoria de los alfajores fue del 34%.'
Legislación Anterior
Texto original del Decreto 624 de 1989:
ARTÍCULO 2. TARIFA DE LOS ALFAJORES. La tarifa derogada de los alfajores era del 30%.
ARTÍCULO 3. PLAZOS. Los plazos los fija el Gobierno.
`,
  );
  writeFileSync(
    path.join(carpeta, 'ley_9999_2025.md'),
    `${encabezado({ title: 'Ley 9999 de 2025', type: 'ley', entity: 'congreso', number: '9999', year: '2025' })}
ARTÍCULO 7o. Modifíquese el artículo 3 del Estatuto Tributario, el cual quedará así:
Artículo 3. Plazos. Los plazos de los alfajores vencen en marzo.
`,
  );
  writeFileSync(path.join(carpeta, '_nota_interna.md'), 'alfajores alfajores alfajores');
});
afterAll(() => rmSync(carpeta, { recursive: true, force: true }));

const buscar = (consulta: string, filtro = {}) => buscarNormas(consulta, 5, filtro, carpeta);

describe('búsqueda de normas en archivos', () => {
  it('pone primero el texto vigente y rotula el anterior', async () => {
    const res = await buscar('Art. 2 E.T. tarifa alfajores');
    expect(res[0]).toMatchObject({ clase: 'vigente' });
    expect(res[0].content).toContain('35%');
    const derogado = res.find((r) => r.content.includes('30%'));
    expect(derogado?.clase).toBe('anterior');
    expect(derogado?.content).toContain('TEXTO ANTERIOR, NO VIGENTE');
  });

  it('una copia dentro de las notas no pasa por texto vigente', async () => {
    const res = await buscar('tarifa transitoria alfajores');
    expect(res.find((r) => r.content.includes('34%'))?.clase).not.toBe('vigente');
  });

  it('la ley que modifica se encuentra por su artículo y por el que cambia', async () => {
    for (const consulta of ['artículo 7 de la Ley 9999 de 2025', 'art. 3 de la Ley 9999']) {
      const [primero] = await buscar(consulta);
      expect(primero.source).toBe('ley_9999_2025.md');
      expect(primero.content).toContain('vencen en marzo');
    }
  });

  it('no inventa fuente para lo que no está ni lee notas internas', async () => {
    expect(await buscar('receta de arepas de choclo')).toEqual([]);
    expect(await buscar('Ley 8888 de 2020')).toEqual([]);
    expect((await buscar('alfajores')).some((r) => r.source.startsWith('_'))).toBe(false);
  });

  it('respeta los filtros', async () => {
    expect((await buscar('plazos alfajores', { docType: 'ley' })).every((r) => r.docType === 'ley')).toBe(true);
    expect(await buscar('plazos alfajores', { year: 1950 })).toEqual([]);
  });
});
