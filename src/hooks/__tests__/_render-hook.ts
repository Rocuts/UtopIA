import { act, createElement } from 'react';
import type { Root } from 'react-dom/client';
import { mountPoint } from './_dom';

export interface HookHandle<P, R> {
  readonly current: R;
  /** Un valor por render confirmado, en orden. */
  readonly history: R[];
  rerender: (props: P) => Promise<void>;
  unmount: () => Promise<void>;
}

/** Monta un hook en un DOM real (linkedom) y espera a que asienten los efectos. */
export async function renderHook<P, R>(useHook: (props: P) => R, props: P): Promise<HookHandle<P, R>> {
  const container = mountPoint();
  const { createRoot } = await import('react-dom/client');
  const history: R[] = [];
  function Probe({ value }: { value: P }) {
    history.push(useHook(value));
    return null;
  }
  const root: Root = createRoot(container);
  const render = async (value: P) => {
    await act(async () => {
      root.render(createElement(Probe, { value }));
    });
  };
  await render(props);
  return {
    get current() {
      return history[history.length - 1];
    },
    history,
    rerender: render,
    unmount: () => act(async () => root.unmount()),
  };
}

export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
