import type { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const insertados = vi.hoisted(() => [] as Array<{ year: number }>);
vi.mock('@/lib/security/cron-auth', () => ({ checkCronAuth: () => null }));
vi.mock('@/lib/scrapers/dian-scraper', () => ({
  ANIOS_CON_COMUNICADO: [2026],
  scrapeDIANCalendar: vi.fn(async () => ({ deadlines: [], source: 'dian-pdf', sourceUrl: 'u', hash: 'h'.repeat(64) })),
}));
vi.mock('@/lib/db/client', () => ({
  getDb: () => {
    const q = {
      select: () => q, from: () => q, where: () => q, orderBy: () => q,
      limit: async () => [],
      insert: () => ({ values: async (v: { year: number }) => { insertados.push(v); } }),
    };
    return q;
  },
}));
const invalidateCache = vi.hoisted(() => vi.fn());
vi.mock('@/lib/calendars/source', () => ({ invalidateCache }));
import { scrapeDIANCalendar } from '@/lib/scrapers/dian-scraper';
import { GET } from '../route';

beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); insertados.length = 0; });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const correr = () => GET(new Request('http://x/api/cron/calendar-sync') as NextRequest);

describe('cron calendar-sync — año', () => {
  it('sincroniza el año en curso en Bogotá', async () => {
    vi.setSystemTime(new Date('2027-01-01T04:00:00Z')); // aún 2026 en Bogotá
    expect((await correr()).status).toBe(200);
    expect(scrapeDIANCalendar).toHaveBeenCalledWith(2026);
    expect(insertados.map((v) => v.year)).toEqual([2026]);
    expect(invalidateCache).toHaveBeenCalledTimes(1);
  });

  it('en 2027, sin comunicado configurado, lo dice y no escribe nada', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.setSystemTime(new Date('2027-01-02T11:00:00Z'));
    const res = await correr();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, action: 'sin_fuente_oficial', year: 2027 });
    expect(scrapeDIANCalendar).not.toHaveBeenCalled();
    expect(insertados).toEqual([]);
    expect(invalidateCache).not.toHaveBeenCalled();
  });
});
