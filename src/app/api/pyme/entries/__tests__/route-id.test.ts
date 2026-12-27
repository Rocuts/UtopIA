// POST /api/pyme/entries con `id` generado por el equipo: reenviar la misma
// anotación (respuesta perdida, cola sin conexión) no la registra dos veces.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import type { NewPymeEntry, PymeEntry } from '@/lib/db/schema';

const filas = vi.hoisted(() => new Map<string, PymeEntry>());

vi.mock('@/lib/auth/require-session', () => ({
  requireAuthSession: async () => ({ ok: true }),
}));
vi.mock('@/lib/db/workspace', () => ({ getOrCreateWorkspace: async () => ({ id: 'ws-1' }) }));

const LIBRO = '11111111-1111-4111-8111-111111111111';
const OTRO_LIBRO = '22222222-2222-4222-8222-222222222222';
const ID = '33333333-3333-4333-8333-333333333333';

// Base simulada con la semántica de la llave primaria; el SQL real se ejercita
// a través de `insertEntryOnce`.
vi.mock('@/lib/db/client', () => ({
  getDb: () => ({
    insert: () => ({
      values: (v: NewPymeEntry) => ({
        onConflictDoNothing: () => ({
          returning: async () => {
            const id = v.id ?? crypto.randomUUID();
            if (filas.has(id)) return [];
            const fila = { confidence: null, ...v, id } as PymeEntry;
            filas.set(id, fila);
            return [fila];
          },
        }),
      }),
    }),
    select: () => ({
      from: () => ({
        where: (cond: SQL) => ({
          limit: async () => {
            const { params } = new PgDialect().sqlToQuery(cond);
            return [...filas.values()].filter((f) => params.includes(f.id) && params.includes(f.bookId));
          },
        }),
      }),
    }),
  }),
}));
vi.mock('../../_lib/ownership', async (original) => ({
  ...(await original<typeof import('../../_lib/ownership')>()),
  assertBookOwned: async () => ({}),
}));

import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { POST } from '../route';

const post = (extra: object) =>
  POST(
    new Request('http://localhost/api/pyme/entries', {
      method: 'POST',
      body: JSON.stringify({
        bookId: LIBRO,
        entryDate: '2026-12-20',
        description: 'Venta',
        kind: 'ingreso',
        amount: 1000,
        ...extra,
      }),
    }) as NextRequest,
  );

beforeEach(() => filas.clear());

describe('POST /api/pyme/entries', () => {
  it('sin id crea una anotación nueva cada vez', async () => {
    expect((await post({})).status).toBe(201);
    expect((await post({})).status).toBe(201);
    expect(filas.size).toBe(2);
  });

  it('el mismo id no duplica: la segunda vez devuelve la guardada', async () => {
    expect((await post({ id: ID })).status).toBe(201);
    const otra = await post({ id: ID, amount: 9 });
    expect(otra.status).toBe(200);
    expect((await otra.json()).entry).toMatchObject({ id: ID, amount: 1000 });
    expect(filas.size).toBe(1);
  });

  it('un id que ya es de otro libro da 409 sin datos de esa anotación', async () => {
    await post({ id: ID, bookId: OTRO_LIBRO, description: 'reservado' });
    const res = await post({ id: ID });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: 'entry_id_conflict' });
  });

  it('rechaza un id que no es uuid', async () => {
    expect((await post({ id: '1' })).status).toBe(400);
  });
});
