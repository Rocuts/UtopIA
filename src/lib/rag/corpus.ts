/**
 * Lectura de `src/data/tax_docs`: metadatos y rótulo de cada norma. Lo usan la
 * ingesta a la base y la búsqueda directa en los archivos (`normas-locales`).
 */

// ---------------------------------------------------------------------------
// Frontmatter parser
// ---------------------------------------------------------------------------

export function parseFrontmatter(text: string): {
  metadata: Record<string, string>;
  content: string;
} {
  const match = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) return { metadata: {}, content: text };
  const metadata: Record<string, string> = {};
  match[1].split('\n').forEach((line) => {
    const [key, ...rest] = line.split(':');
    if (key && rest.length) {
      // Quita comillas envolventes (YAML strings tipo `year: "2023"` o `title: 'X'`).
      // Sin esto `Number('"2023"')` = NaN → Postgres rechaza el INSERT entero,
      // bloqueando ~360 normativos. Bug detectado tras corrida fallida 2026-05.
      const raw = rest.join(':').trim();
      const stripped = raw.replace(/^["']|["']$/g, '');
      metadata[key.trim()] = stripped;
    }
  });
  return { metadata, content: match[2] };
}

// ---------------------------------------------------------------------------
// Static contextual prefix from frontmatter (cheap, deterministic)
// ---------------------------------------------------------------------------

export function getStaticPrefix(metadata: Record<string, string>, filename: string): string {
  const { type, number, year, entity } = metadata;
  if (type && number && year) {
    switch (type) {
      case 'ley':
        return `Ley ${number} de ${year} — Normativa tributaria colombiana aprobada por el Congreso.`;
      case 'decreto':
        return `Decreto ${number} de ${year} — Decreto reglamentario expedido por la Presidencia.`;
      case 'resolucion':
        if (entity === 'dian')
          return `Resolución DIAN ${number} de ${year} — Regulación administrativa de la DIAN.`;
        return `Resolución ${entity ? entity.toUpperCase() + ' ' : ''}${number} de ${year}.`;
      case 'circular':
        return `Circular ${entity ? entity.toUpperCase() + ' ' : ''}${number} de ${year} — Instrucciones operativas.`;
      case 'decision':
        return `Decisión CAN ${number} — Normativa de la Comunidad Andina de Naciones.`;
      case 'estatuto':
        return 'Estatuto Tributario de Colombia — Código fiscal principal.';
      default:
        break;
    }
  }
  if (type === 'estatuto') return 'Estatuto Tributario de Colombia — Código fiscal principal.';
  if (metadata.title) return metadata.title;
  return `Documento: ${filename}`;
}
