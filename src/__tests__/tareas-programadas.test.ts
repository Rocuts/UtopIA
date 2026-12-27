import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { config } from '../../vercel';

describe('tareas programadas', () => {
  const tareas = (config.crons ?? []).map((c) => ({ ...c, campos: c.schedule.split(' ') }));

  it('todas apuntan a una ruta que existe', () => {
    expect(tareas.length).toBeGreaterThan(0);
    for (const t of tareas) expect(existsSync(`src/app${t.path}/route.ts`), t.path).toBe(true);
  });

  // Cada encendido de la base se cobra; ver el comentario de `crons` en vercel.ts.
  it('las diarias caben en un solo encendido de la base', () => {
    const minutos = tareas
      .filter((t) => t.campos[2] === '*')
      .map(({ path, campos: [min, hora] }) => {
        expect(`${min} ${hora}`, path).toMatch(/^\d+ \d+$/);
        return Number(hora) * 60 + Number(min);
      });
    expect(Math.max(...minutos) - Math.min(...minutos)).toBeLessThan(5);
  });
});
