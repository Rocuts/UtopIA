// DOM mínimo para montar hooks/componentes con efectos reales. El proyecto no
// tiene jsdom; `linkedom` ya viene en el árbol de dependencias.
import { parseHTML } from 'linkedom';

let installed = false;

/** Idempotente: react-dom captura `window` al importarse, así que hay uno por archivo. */
export function installDom(): void {
  if (installed) return;
  installed = true;
  const { window } = parseHTML('<!doctype html><html><body></body></html>');
  const g = globalThis as unknown as Record<string, unknown>;
  g.window = window;
  g.document = window.document;
  g.HTMLElement = window.HTMLElement;
  g.HTMLIFrameElement = (window as unknown as Record<string, unknown>).HTMLIFrameElement ?? class {};
  g.Node = window.Node;
  g.IS_REACT_ACT_ENVIRONMENT = true;
}

/** Contenedor nuevo y vacío para un `createRoot`. */
export function mountPoint(): HTMLElement {
  installDom();
  const el = document.createElement('div');
  document.body.appendChild(el);
  return el;
}
