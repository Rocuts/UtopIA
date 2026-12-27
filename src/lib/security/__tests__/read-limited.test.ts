import { describe, expect, it, vi } from 'vitest';
import { BodyTooLargeError, readLimited } from '../read-limited';

describe('readLimited', () => {
  const stream = (chunks: number, size: number, cancel = vi.fn()) => {
    let sent = 0;
    return {
      cancel,
      sent: () => sent,
      body: new ReadableStream<Uint8Array>({
        pull(c) {
          if (sent++ < chunks) c.enqueue(new Uint8Array(size));
          else c.close();
        },
        cancel,
      }),
    };
  };

  it('devuelve el contenido dentro del tope', async () => {
    const s = stream(3, 10);
    expect((await readLimited({ headers: new Headers(), body: s.body }, 30)).length).toBe(30);
    expect((await readLimited({ headers: new Headers(), body: null }, 30)).length).toBe(0);
  });

  it('corta por bytes reales aunque no haya content-length', async () => {
    const s = stream(1000, 10);
    await expect(readLimited({ headers: new Headers(), body: s.body }, 30)).rejects.toThrow(BodyTooLargeError);
    expect(s.sent()).toBeLessThan(10);
    expect(s.cancel).toHaveBeenCalled();
  });

  it('rechaza por content-length sin leer', async () => {
    const s = stream(1, 10);
    await expect(
      readLimited({ headers: new Headers({ 'content-length': '31' }), body: s.body }, 30),
    ).rejects.toThrow(BodyTooLargeError);
  });
});
