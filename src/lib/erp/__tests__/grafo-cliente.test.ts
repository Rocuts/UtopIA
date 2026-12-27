// ---------------------------------------------------------------------------
// Los conectores ERP usan `node:https`: ningún componente de cliente puede
// alcanzarlos por imports de valor (estáticos o dinámicos). `tsc` no lo detecta;
// sin esta prueba sólo fallaría el build de producción.
// ---------------------------------------------------------------------------
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const SRC = path.resolve(__dirname, '../../..');

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : sources(p);
    return /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

function resolveImport(from: string, spec: string): string | undefined {
  const base = spec.startsWith('@/')
    ? path.join(SRC, spec.slice(2))
    : spec.startsWith('.')
      ? path.resolve(path.dirname(from), spec)
      : null;
  if (!base) return undefined;
  return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find(
    (c) => fs.existsSync(c) && fs.statSync(c).isFile(),
  );
}

function valueImports(file: string, text: string): string[] {
  const specs: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const named = clause?.namedBindings;
      const onlyTypes =
        clause?.isTypeOnly ||
        (clause && !clause.name && named && ts.isNamedImports(named) && named.elements.length > 0 &&
          named.elements.every((e) => e.isTypeOnly));
      if (!onlyTypes) specs.push((node.moduleSpecifier as ts.StringLiteral).text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && !node.isTypeOnly) {
      specs.push((node.moduleSpecifier as ts.StringLiteral).text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [arg] = node.arguments;
      if (arg && ts.isStringLiteral(arg)) specs.push(arg.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false));
  return specs.flatMap((s) => resolveImport(file, s) ?? []);
}

const directive = (text: string, name: string) =>
  new RegExp(`^(?:\\s|//.*\\n|/\\*[\\s\\S]*?\\*/)*['"]${name}['"]`).test(text);

it('ningún componente de cliente alcanza src/lib/erp ni la salida HTTP de servidor', () => {
  const parent = new Map<string, string | null>();
  for (const f of sources(SRC)) {
    if (directive(fs.readFileSync(f, 'utf8'), 'use client')) parent.set(f, null);
  }
  expect(parent.size).toBeGreaterThan(50);
  const queue = [...parent.keys()];
  for (let file = queue.pop(); file; file = queue.pop()) {
    const text = fs.readFileSync(file, 'utf8');
    if (directive(text, 'use server')) continue; // el cliente sólo recibe la referencia
    for (const dep of valueImports(file, text)) {
      if (parent.has(dep)) continue;
      parent.set(dep, file);
      queue.push(dep);
    }
  }
  const chains = [...parent.keys()]
    .filter((f) => /src\/lib\/(erp\/validate-base-url|security\/ssrf-fetch)\.ts$/.test(f))
    .map((f) => {
      const chain: string[] = [];
      for (let x: string | null | undefined = f; x; x = parent.get(x)) chain.push(path.relative(SRC, x));
      return chain.join(' ← ');
    });
  expect(chains).toEqual([]);
}, 30_000);
