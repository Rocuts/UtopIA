// ---------------------------------------------------------------------------
// Toda ruta comprueba quién llama: sesión, llave de API, secreto de servidor o
// firma. Las públicas se declaran aquí de forma explícita.
// ---------------------------------------------------------------------------
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const API_ROOT = path.resolve(__dirname, '..');
const PUBLIC = [
  'auth/[...all]', // BetterAuth
  'calendar/verified',
  'macro/current',
  'system/capabilities',
  'v1/docs',
  'v1/openapi.json',
  'verificar', // verificación de la firma por quien recibió el informe; límite por IP
];
const GATE =
  /await requireAuthSession\(|withApiV1\(|checkCronAuth\(|timingSafeEqual\(|verifyUnsubscribeToken\(|(?:check|require|assert|is|verify)Admin\w*\(/;

function routes(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : routes(p);
    return e.name === 'route.ts' ? [p] : [];
  });
}

describe('puerta de acceso de las rutas', () => {
  it.each(routes(API_ROOT).map((f) => [path.relative(API_ROOT, path.dirname(f)), f]))(
    '%s',
    (name, file) => {
      const source = fs.readFileSync(file, 'utf8');
      if (PUBLIC.includes(name)) return;
      expect(source).toMatch(GATE);
      if (source.includes('await requireAuthSession(')) {
        // Una puerta por cada método exportado.
        const handlers = source.match(/export async function (GET|POST|PUT|PATCH|DELETE)\b/g) ?? [];
        const gates = source.match(/await requireAuthSession\(/g) ?? [];
        expect(gates.length).toBeGreaterThanOrEqual(handlers.length);
      }
    },
  );
});
