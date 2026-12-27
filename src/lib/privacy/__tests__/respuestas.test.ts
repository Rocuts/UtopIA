import { afterEach, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { responderError } from '../respuestas';

afterEach(() => vi.restoreAllMocks());

it('distingue una migración pendiente de cualquier otro fallo', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const pg = Object.assign(new Error('relation "privacy_consents" does not exist'), { code: '42P01' });
  const pendiente = responderError('t', new Error('Failed query', { cause: pg }));
  expect(pendiente.status).toBe(503);
  expect(await pendiente.json()).toEqual({ error: 'almacen_no_disponible' });

  const otro = responderError('t', new Error('x', { cause: Object.assign(new Error(), { code: '23505' }) }));
  expect(otro.status).toBe(500);
  expect(await otro.json()).toEqual({ error: 'error_interno' });
});
