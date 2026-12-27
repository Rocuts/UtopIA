// ---------------------------------------------------------------------------
// /login — nombre accesible de los campos y honestidad de los controles
// ---------------------------------------------------------------------------
// TRES DEFECTOS QUE ESTE TEST FIJA (auditoria 2026-08):
//
//  1. Los <label> eran hermanos del <input>, sin `htmlFor`, y los <input> no
//     tenian `id`. Resultado: nombre accesible VACIO. Un lector de pantalla
//     anuncia "cuadro de edicion" sin decir cual, y hacer clic en la etiqueta
//     no enfoca el campo. Es la pantalla de entrada al producto.
//  2. "SSO empresarial" y "Llave de acceso" eran <button> sin `onClick`: al
//     pulsarlos no pasaba nada. No hay servidor que los atienda, asi que la
//     pantalla no los ofrece ni los anuncia, y no deja ningun boton muerto.
//  3. `rememberMe` tenia estado y checkbox, pero el valor no viajaba a ninguna
//     parte: la casilla no hacia nada.
//
// El render es SSR estatico (`renderToStaticMarkup`) porque el proyecto no
// tiene jsdom ni testing-library; alcanza de sobra para verificar la relacion
// label/input y los atributos de los controles, que es markup puro.
// ---------------------------------------------------------------------------

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const searchParamsRef = vi.hoisted(() => ({ value: '' }));
const signInEmail = vi.hoisted(() =>
  vi.fn(async (_args: Record<string, unknown>) => ({ error: null })),
);
const signUpEmail = vi.hoisted(() =>
  vi.fn(async (_args: Record<string, unknown>) => ({ error: null })),
);

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(searchParamsRef.value),
}));

vi.mock('@/lib/auth/client', () => ({
  authClient: {
    signIn: { email: signInEmail },
    signUp: { email: signUpEmail },
  },
}));

vi.mock('@/context/LanguageContext', () => ({
  useLanguage: () => ({ language: 'es', setLanguage: () => {}, t: dict.es }),
}));

import { dict } from '@/lib/i18n/dictionaries';
import { describeAuthError } from '../errores';
import LoginPage, { signInWithCredentials } from '../page';

/** Ids declarados por los `for=` presentes en el markup. */
function labelTargets(html: string): string[] {
  return [...html.matchAll(/<label[^>]*\sfor="([^"]+)"/g)].map((m) => m[1]);
}

/** Todas las etiquetas `<input ...>` del markup. */
function inputTags(html: string): string[] {
  return [...html.matchAll(/<input\b[^>]*>/g)].map((m) => m[0]);
}

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? m[1] : null;
}

beforeEach(() => {
  searchParamsRef.value = '';
  signInEmail.mockClear();
  signUpEmail.mockClear();
});

describe('nombre accesible de los campos', () => {
  it('modo login: cada input esta asociado a un label por id/for', () => {
    const html = renderToStaticMarkup(<LoginPage />);
    const targets = labelTargets(html);

    for (const tag of inputTags(html)) {
      const id = attr(tag, 'id');
      expect(id, `input sin id: ${tag}`).toBeTruthy();
      expect(targets, `ningun <label for> apunta a "${id}"`).toContain(id!);
    }
  });

  it('modo signup: el campo de nombre tambien queda asociado', () => {
    searchParamsRef.value = 'mode=signup';
    const html = renderToStaticMarkup(<LoginPage />);
    const targets = labelTargets(html);

    const tags = inputTags(html);
    // name + email + password
    expect(tags.length).toBeGreaterThanOrEqual(3);
    for (const tag of tags) {
      const id = attr(tag, 'id');
      expect(id, `input sin id: ${tag}`).toBeTruthy();
      expect(targets).toContain(id!);
    }
  });
});

describe('controles sin implementacion', () => {
  it.each(['', 'mode=signup'])('no ofrece ni anuncia metodos de ingreso que no existen (%s)', (params) => {
    searchParamsRef.value = params;
    const html = renderToStaticMarkup(<LoginPage />);
    expect(html).not.toMatch(/SSO|llave de acceso|pr[oó]ximamente/i);
    // Los botones que quedan tienen accion: ninguno nace desactivado.
    const buttons = [...html.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]);
    expect(buttons.length).toBeGreaterThan(0);
    for (const btn of buttons) expect(btn).not.toMatch(/\sdisabled(=""|\s|>)/);
  });

  it('el registro avisa que solo entran los correos habilitados', () => {
    searchParamsRef.value = 'mode=signup';
    expect(renderToStaticMarkup(<LoginPage />)).toContain('los correos que habilita el administrador');
  });
});

describe('errores de ingreso', () => {
  it.each([
    [{ status: 401 }, 'login', /no coinciden/],
    [{ status: 422, code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL' }, 'signup', /Ya hay una cuenta/],
    [{ status: 403, message: 'FORBIDDEN' }, 'signup', /no está habilitado/],
    [{ status: 400, code: 'INVALID_TOKEN' }, 'reset', /venció o ya se usó/],
    [{ status: 429 }, 'login', /demasiados intentos/],
    [{ status: 500, message: 'Internal Server Error' }, 'login', /no responde/],
    [{ status: 400, message: 'Unknown' }, 'recover', /No se pudo pedir el enlace/],
  ] as const)('%j se explica en español', (err, action, text) => {
    expect(describeAuthError(err, action, 'es')).toMatch(text);
  });
});

describe('Recordarme', () => {
  it('el valor de la casilla viaja al cliente de autenticacion', async () => {
    await signInWithCredentials({ email: 'a@b.co', password: 'x', rememberMe: false });
    expect(signInEmail).toHaveBeenCalledWith({
      email: 'a@b.co',
      password: 'x',
      rememberMe: false,
    });

    signInEmail.mockClear();
    await signInWithCredentials({ email: 'a@b.co', password: 'x', rememberMe: true });
    expect(signInEmail.mock.calls[0][0]).toMatchObject({ rememberMe: true });
  });
});
