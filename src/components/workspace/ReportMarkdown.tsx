'use client';

import type { ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import { MARKDOWN_SANITIZE_SCHEMA } from '@/lib/security/markdown-sanitize-schema';
import { cn } from '@/lib/utils';
import { CodeBlockPre } from './chat/CodeBlockPre';

// ─── Tablas de cifras ────────────────────────────────────────────────────────
// Una columna es de cifras si todas sus celdas lo son; así su encabezado
// también queda a la derecha. La primera columna (cuenta o concepto) nunca.

interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

const FIGURE =
  /^[(\-−]*\s*(?:COP\s*)?\$?\s*[(\-−]*\s*\d[\d.,]*\s*\)?\s*(?:%|x|pp|veces|times|días|days|COP)?\s*\)?$/i;
const NO_FIGURE = /^(?:|N\/D|N\/A|[—–-])$/i;
const CODE_HEADER = /cuenta|código|codigo|puc|account|code|nota|note|art/i;

const textOf = (node: HastNode): string =>
  node.type === 'text' ? (node.value ?? '') : (node.children ?? []).map(textOf).join('');

const elements = (node: HastNode, ...tags: string[]): HastNode[] =>
  (node.children ?? []).flatMap((child) =>
    child.tagName && tags.includes(child.tagName) ? [child] : elements(child, ...tags),
  );

function markTable(table: HastNode) {
  const rows = elements(table, 'tr').map((row) => ({ row, cells: elements(row, 'td', 'th') }));
  const [header, ...body] = rows;
  if (!header) return;
  header.cells.forEach((head, column) => {
    if (column === 0 || CODE_HEADER.test(textOf(head))) return;
    const values = body.map(({ cells }) => (cells[column] ? textOf(cells[column]).trim() : ''));
    if (!values.some((v) => FIGURE.test(v))) return;
    if (!values.every((v) => FIGURE.test(v) || NO_FIGURE.test(v))) return;
    for (const { cells } of rows) {
      if (cells[column])
        cells[column].properties = { ...cells[column].properties, className: ['cifra'] };
    }
  });
  for (const { row, cells } of body) {
    if (cells.some((cell, i) => i < 2 && /^total\b/i.test(textOf(cell).trim()))) {
      row.properties = { ...row.properties, className: ['total'] };
    }
  }
}

function rehypeFigureTables() {
  return (root: unknown) => {
    for (const table of elements(root as HastNode, 'table')) markTable(table);
  };
}

const HEADING = 'font-heading leading-display text-n-1000 text-balance first:mt-0';

const COMPONENTS: Components = {
  h1: ({ children }) => <h2 className={cn(HEADING, 'mb-3 mt-10 text-xl')}>{children}</h2>,
  h2: ({ children }) => <h2 className={cn(HEADING, 'mb-3 mt-10 text-xl')}>{children}</h2>,
  h3: ({ children }) => <h3 className={cn(HEADING, 'mb-2 mt-7 text-lg')}>{children}</h3>,
  h4: ({ children }) => <h4 className="mb-2 mt-5 font-semibold text-n-1000">{children}</h4>,
  table: ({ children }) => (
    <div className="styled-scrollbar my-5 overflow-x-auto">
      <table className="tabla border-separate!">{children}</table>
    </div>
  ),
  blockquote: ({ children }) => (
    <div role="note" className="my-5 border-y border-n-200 py-3 text-n-800">
      {children}
    </div>
  ),
  hr: () => <hr className="my-8 border-n-200" />,
  a: ({ href, children }) => (
    <a href={href} target={href?.startsWith('#') ? undefined : '_blank'} rel="noopener noreferrer">
      {children}
    </a>
  ),
  pre: ({ children }) => <CodeBlockPre>{children}</CodeBlockPre>,
};

/** En una conversación los títulos no compiten con los de la pantalla. */
const CHAT_COMPONENTS: Components = {
  ...COMPONENTS,
  h1: ({ children }) => <h3 className={cn(HEADING, 'mb-2 mt-6 text-lg')}>{children}</h3>,
  h2: ({ children }) => <h3 className={cn(HEADING, 'mb-2 mt-6 text-lg')}>{children}</h3>,
  h3: ({ children }) => <h4 className="mb-1.5 mt-5 font-semibold text-n-1000">{children}</h4>,
  h4: ({ children }) => <h4 className="mb-1.5 mt-4 font-medium text-n-1000">{children}</h4>,
};

/** Texto en Markdown del informe y de las consultas, ya saneado. */
export function ReportMarkdown({
  children,
  chat = false,
  className,
}: {
  children: string;
  /** Títulos más pequeños, para respuestas dentro de una conversación. */
  chat?: boolean;
  className?: string;
}): ReactNode {
  return (
    <div
      className={cn(
        'prose max-w-none break-words text-md leading-body text-n-800! [&>:last-child]:mb-0!',
        className,
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeSanitize, MARKDOWN_SANITIZE_SCHEMA], rehypeFigureTables]}
        components={chat ? CHAT_COMPONENTS : COMPONENTS}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
