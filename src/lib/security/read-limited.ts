// ---------------------------------------------------------------------------
// Lectura de un cuerpo con tope de bytes REALES.
//
// `content-length` lo declara el emisor (y puede faltar): sirve para rechazar
// pronto, no como límite. Aquí se corta la lectura en cuanto se supera el tope.
// ---------------------------------------------------------------------------

export class BodyTooLargeError extends Error {
  constructor(public readonly maxBytes: number) {
    super(`El contenido supera el máximo de ${maxBytes} bytes.`);
    this.name = 'BodyTooLargeError';
  }
}

export async function readLimited(
  source: { headers: Headers; body: ReadableStream<Uint8Array> | null },
  maxBytes: number,
): Promise<Buffer> {
  if (Number(source.headers.get('content-length') ?? 0) > maxBytes) {
    await source.body?.cancel().catch(() => undefined);
    throw new BodyTooLargeError(maxBytes);
  }
  if (!source.body) return Buffer.alloc(0);

  const reader = source.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks, total);
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new BodyTooLargeError(maxBytes);
    }
    chunks.push(value);
  }
}
