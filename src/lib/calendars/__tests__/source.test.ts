import { beforeEach, describe, expect, it, vi } from 'vitest';

const filas = vi.hoisted(() => ({ porConsulta: [] as unknown[][], consultas: 0 }));
vi.mock('@/lib/db/client', () => ({
  getDb: () => {
    const q = {
      select: () => q, from: () => q, where: () => q, orderBy: () => q,
      limit: async () => { filas.consultas += 1; return filas.porConsulta.shift() ?? []; },
    };
    return q;
  },
}));

import { getVerifiedNational, invalidateCache } from '../source';

beforeEach(() => {
  invalidateCache();
  filas.porConsulta = [];
  filas.consultas = 0;
});

describe('getVerifiedNational — resolución del año', () => {
  it('sin fila en Postgres sirve el estático DEL AÑO pedido', async () => {
    const r = await getVerifiedNational(2027);
    expect(r.source).toBe('static-fallback');
    expect(r.deadlines.length).toBeGreaterThan(0);
    expect(r.deadlines.every((d) => /^(2027|2028-01)/.test(d.dueDate))).toBe(true);
  });

  it('un año sin calendario es none, vacío y sin decreto', async () => {
    expect(await getVerifiedNational(2028)).toEqual({
      deadlines: [], source: 'none', verifiedAt: null, decreeNumber: null,
    });
  });

  it('la caché guarda los dos años a la vez sin mezclarlos', async () => {
    const a = await getVerifiedNational(2026);
    const b = await getVerifiedNational(2027);
    expect(await getVerifiedNational(2026)).toBe(a);
    expect(await getVerifiedNational(2027)).toBe(b);
    expect(b).not.toBe(a);
    expect(filas.consultas).toBe(2);
  });
});
