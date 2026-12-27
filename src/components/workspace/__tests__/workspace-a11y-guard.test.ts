import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/**
 * Regresiones de accesibilidad del workspace que ni tsc ni eslint ven:
 *  - campos de formulario sin nombre (label hermano sin `htmlFor`);
 *  - diálogos `aria-modal` sin trampa de foco, o con el ref sin asignar (la
 *    paleta declaraba la trampa sobre un ref que nadie montaba);
 *  - `useReducedMotion` de motion/react, que rompe la hidratación;
 *  - colores que no siguen el tema.
 */

const SRC = resolve(__dirname, '../../..');
const leer = (rel: string) =>
  readFileSync(join(SRC, rel), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

function tsx(dir: string): string[] {
  return readdirSync(join(SRC, dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.tsx') && !e.parentPath.includes('__tests__'))
    .map((e) => relative(SRC, join(e.parentPath, e.name)));
}

const COMPONENTES = tsx('components').filter((f) => !f.startsWith('components/settings/'));
const RUTAS = tsx('app/workspace');

/** Etiquetas de apertura completas: los `=>` de los manejadores no las cortan. */
function aperturas(src: string, tag: string): string[] {
  return [...src.matchAll(new RegExp(`<${tag}(?=[\\s>])`, 'g'))].map((m) => {
    let depth = 0;
    let i = m.index;
    for (; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      else if (src[i] === '>' && depth === 0) break;
    }
    return src.slice(m.index, i + 1);
  });
}

describe('formularios: todo campo tiene nombre accesible', () => {
  it.each([
    'components/workspace/intake/DianDefenseIntake.tsx',
    'components/workspace/intake/TaxRefundIntake.tsx',
    'components/workspace/intake/DueDiligenceIntake.tsx',
    'components/workspace/intake/FinancialIntelIntake.tsx',
    'components/workspace/intake/GenericPipelineIntake.tsx',
    'components/workspace/contabilidad/BankAccountForm.tsx',
  ])('%s', (rel) => {
    const src = leer(rel);
    const campos = ['input', 'select', 'textarea'].flatMap((t) => aperturas(src, t));
    const ids = new Set(campos.map((c) => c.match(/\sid="([^"]+)"/)?.[1]));
    const destinos = aperturas(src, 'label').map((l) => l.match(/htmlFor="([^"]+)"/)?.[1]);
    expect(campos.length).toBeGreaterThan(0);
    expect(ids.has(undefined)).toBe(false);
    expect(destinos.filter((d) => !d || !ids.has(d))).toEqual([]);
    // Un grupo de botones se nombra con aria-labelledby, no con <label>.
    for (const [, id] of src.matchAll(/aria-labelledby="([^"]+)"/g)) {
      expect(src).toContain(`id="${id}"`);
    }
  });
});

describe('diálogos', () => {
  const conDialogo = COMPONENTES.filter((f) => /role="dialog"|<dialog[\s>]/.test(leer(f)));

  it('el detector encuentra los diálogos del workspace', () => {
    expect(conDialogo).toContain('components/workspace/CommandPalette.tsx');
    expect(conDialogo).toContain('components/workspace/contabilidad/ImportStatementDialog.tsx');
  });

  it.each(conDialogo)('%s atrapa el foco sobre un ref montado y tiene nombre', (rel) => {
    const src = leer(rel);
    const refs = [...src.matchAll(/(?:useFocusTrap\(|trapTabKey\(\w+, )(\w+)(?:\.current)?/g)].map((m) => m[1]);
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) {
      if (ref !== 'e') expect(src).toContain(`ref={${ref}}`);
    }
    const dialogos = [...aperturas(src, 'div'), ...aperturas(src, 'motion\\.div'), ...aperturas(src, 'dialog')]
      .filter((t) => /role="dialog"|^<dialog/.test(t));
    expect(dialogos.length).toBeGreaterThan(0);
    expect(dialogos.filter((t) => !/aria-label(ledby)?=/.test(t))).toEqual([]);
  });
});

describe('tema y movimiento', () => {
  it('nadie importa useReducedMotion de motion/react (no es apto para SSR)', () => {
    const malos = [...COMPONENTES, ...RUTAS].filter((f) =>
      /import \{[^}]*\buseReducedMotion\b[^}]*\} from 'motion\/react'/.test(leer(f)),
    );
    expect(malos).toEqual([]);
  });

  it('ningún componente usa la paleta zinc, que no sigue el tema', () => {
    expect([...COMPONENTES, ...RUTAS].filter((f) => /\bzinc-\d/.test(leer(f)))).toEqual([]);
  });

  it('ninguna clase usa `accent` como color: no existe en el tema y no pinta nada', () => {
    const malos = COMPONENTES.filter((f) => /[\s'"`:](?:bg|border|ring|text)-accent(?:\/\d+)?[\s'"`]/.test(leer(f)));
    expect(malos).toEqual([]);
  });

  it('el workspace tiene límite de error y página de no encontrado', () => {
    for (const f of ['error.tsx', 'not-found.tsx', 'loading.tsx']) {
      expect(existsSync(join(SRC, 'app/workspace', f)), f).toBe(true);
    }
  });
});
