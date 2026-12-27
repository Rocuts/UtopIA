import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { installDom } from './_dom';
import { renderHook } from './_render-hook';
import { focusableElements } from '../useFocusTrap';
import { useReducedMotion } from '../useReducedMotion';

installDom();

function container(html: string): HTMLElement {
  const node = document.createElement('div');
  node.innerHTML = html;
  return node;
}

describe('focusableElements', () => {
  it('devuelve los controles en orden y excluye lo que Tab no alcanza', () => {
    const node = container(`
      <button id="a">A</button>
      <button id="b" disabled>B</button>
      <button id="c" tabindex="-1">C</button>
      <input id="d" type="hidden">
      <a id="e" href="/x">E</a>
      <div hidden><button id="f">F</button></div>
      <div inert><button id="g">G</button></div>
      <textarea id="h"></textarea>
      <div id="i" tabindex="0"></div>`);
    expect(focusableElements(node).map((el) => el.id)).toEqual(['a', 'e', 'h', 'i']);
  });
});

describe('useReducedMotion', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('en el servidor siempre responde false, para que el HTML coincida con el primer render del cliente', () => {
    const Probe = () => createElement('i', null, String(useReducedMotion()));
    expect(renderToString(createElement(Probe))).toBe('<i>false</i>');
  });

  it('en el cliente lee la preferencia y sigue sus cambios', async () => {
    let notify = () => {};
    const media = {
      matches: true,
      addEventListener: (_: string, cb: () => void) => { notify = cb; },
      removeEventListener: () => {},
    };
    vi.stubGlobal('matchMedia', () => media);
    (window as unknown as { matchMedia: unknown }).matchMedia = () => media;
    const h = await renderHook(() => useReducedMotion(), undefined);
    expect(h.current).toBe(true);
    media.matches = false;
    const { act } = await import('react');
    await act(async () => notify());
    expect(h.current).toBe(false);
  });
});
