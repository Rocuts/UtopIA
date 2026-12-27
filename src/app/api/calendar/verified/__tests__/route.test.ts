import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/calendars/source', () => ({
  getVerifiedNational: vi.fn(async () => ({ deadlines: [], source: 'none', verifiedAt: null, decreeNumber: null })),
}));
import { getVerifiedNational } from '@/lib/calendars/source';
import { GET } from '../route';

beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); });
afterEach(() => { vi.useRealTimers(); });

const pedir = (q = '') => GET(new Request(`http://x/api/calendar/verified${q}`));

describe('GET /api/calendar/verified — año', () => {
  it.each([
    ['2027-01-01T04:00:00Z', 2026], // 23:00 del 31-dic en Bogotá
    ['2027-01-01T06:00:00Z', 2027],
  ])('sin year usa el año de Bogotá (%s → %i)', async (ahora, esperado) => {
    vi.setSystemTime(new Date(ahora));
    const res = await pedir();
    expect(getVerifiedNational).toHaveBeenCalledWith(esperado);
    // La respuesta depende del reloj: no puede quedar un día en la CDN.
    expect(res.headers.get('Cache-Control')).toBe('s-maxage=60');
  });

  it('con year usa el pedido', async () => {
    vi.setSystemTime(new Date('2026-12-27T15:00:00Z'));
    const res = await pedir('?year=2027');
    expect(getVerifiedNational).toHaveBeenCalledWith(2027);
    expect(res.headers.get('Cache-Control')).toMatch(/s-maxage=3600/);
  });

  it('rechaza un año inválido', async () => {
    expect((await pedir('?year=abc')).status).toBe(400);
  });
});
