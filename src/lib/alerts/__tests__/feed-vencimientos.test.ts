import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NACIONAL_2026 } from '@/data/calendars/nacional-2026';
import { NACIONAL_2027 } from '@/data/calendars/nacional-2027';
import { getAlertFeed, getAlerts } from '../feed';

vi.mock('@/lib/storage/conversation-history', () => ({ listReports: () => [] }));

const pedidos: number[] = [];
beforeEach(() => {
  pedidos.length = 0;
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const year = Number(new URL(url).searchParams.get('year'));
    pedidos.push(year);
    const deadlines = year === 2026 ? NACIONAL_2026 : year === 2027 ? NACIONAL_2027 : [];
    return new Response(JSON.stringify({ source: 'static-fallback', deadlines }));
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const alertas = async () =>
  (await getAlerts({ userNit: '900123451-7', maxItems: 500 })).map((a) => a.id.replace('deadline:', ''));

describe('avisos de vencimientos al cambiar de año', () => {
  it('en diciembre avisa enero de 2027 sin repetir obligaciones', async () => {
    vi.setSystemTime(new Date('2026-12-27T15:00:00Z'));
    const ids = await alertas();
    expect(pedidos).toEqual([2026, 2027]);
    expect(ids.filter((i) => i.startsWith('2027-01-13:Retención en la Fuente'))).toHaveLength(1);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('el 1-ene-2027 avisa 2027 y ninguna fecha de 2026', async () => {
    vi.setSystemTime(new Date('2027-01-01T15:00:00Z'));
    const ids = await alertas();
    expect(pedidos).toEqual([2027]);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((i) => i.startsWith('2027-'))).toBe(true);
  });

  it('si el calendario no responde lo dice, en vez de aparentar que nada vence', async () => {
    vi.setSystemTime(new Date('2026-12-27T15:00:00Z'));
    expect((await getAlertFeed()).calendarLoaded).toBe(true);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    expect(await getAlertFeed()).toEqual({ alerts: [], calendarLoaded: false });
  });
});
