// Render estático (el proyecto no tiene jsdom): marcado, textos y atributos.

import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const busqueda = vi.hoisted(() => ({ valor: '' }));
const idioma = vi.hoisted(() => ({ valor: 'es' as 'es' | 'en' }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(busqueda.valor),
}));
vi.mock('@/lib/auth/client', () => ({ authClient: { signIn: {}, signUp: {} } }));
vi.mock('@/context/LanguageContext', () => ({
  useLanguage: () => ({ language: idioma.valor, setLanguage: () => {}, t: dict[idioma.valor] }),
}));

import LoginPage from '@/app/login/page';
import Home from '@/app/page';
import { dict } from '@/lib/i18n/dictionaries';
import { leerResponsable, VARIABLES_RESPONSABLE } from '@/lib/privacy/responsable';
import { PasoAutorizacion } from '../PasoAutorizacion';
import { PoliticaPrivacidad } from '../PoliticaPrivacidad';

const casilla = (html: string, id: string) => html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))?.[0];

beforeEach(() => {
  busqueda.valor = '';
  idioma.valor = 'es';
});

describe('casilla de autorización', () => {
  it('en el registro aparece sin marcar, obligatoria y enlazada a /privacidad', () => {
    busqueda.valor = 'mode=signup';
    const html = renderToStaticMarkup(<LoginPage />);
    const input = casilla(html, 'login-autorizacion');
    expect(input).toBeTruthy();
    expect(input).toMatch(/\srequired/);
    expect(input).not.toMatch(/\schecked/);
    expect(html).toContain('href="/privacidad"');
    // No existe un documento de términos: no se puede afirmar que se acepta.
    expect(html).not.toMatch(/acepta nuestros T[eé]rminos/);
  });

  it('no se pide al iniciar sesión', () => {
    expect(casilla(renderToStaticMarkup(<LoginPage />), 'login-autorizacion')).toBeUndefined();
  });

  it('el error de ingreso tiene una región que el lector de pantalla anuncia', () => {
    expect(renderToStaticMarkup(<LoginPage />)).toMatch(/role="alert" id="login-error"/);
  });

  it('a un usuario existente se le pide sin premarcar y puede aplazarla', () => {
    const html = renderToStaticMarkup(
      <PasoAutorizacion canal="ingreso" version="v1" onListo={() => {}} onOmitir={() => {}} />,
    );
    expect(casilla(html, 'paso-autorizacion')).not.toMatch(/\schecked/);
    expect(html).toContain('Ahora no');
  });

  it('si el guardado falla tras el registro, el fallo se ve y sólo queda reintentar', () => {
    const html = renderToStaticMarkup(<PasoAutorizacion canal="registro" version="v1" onListo={() => {}} />);
    expect(html).toContain('no pudimos guardar su autorización');
    expect(html).toContain('Reintentar');
    expect(html).not.toContain('Ahora no');
  });
});

describe('página de la política', () => {
  it('sin configuración muestra cada dato legal como pendiente, sin inventarlo', () => {
    const html = renderToStaticMarkup(<PoliticaPrivacidad responsable={leerResponsable({})} version="v-provisional" />);
    const pendientes = html.match(/Pendiente de configurar/g) ?? [];
    expect(pendientes).toHaveLength(Object.keys(VARIABLES_RESPONSABLE).length);
    expect(html).toContain('esta política es provisional');
  });

  it('con configuración muestra los datos y ningún pendiente', () => {
    const env = Object.fromEntries(Object.values(VARIABLES_RESPONSABLE).map((v) => [v, `dato-${v}`]));
    const html = renderToStaticMarkup(<PoliticaPrivacidad responsable={leerResponsable(env)} version="v1" />);
    expect(html).not.toContain('Pendiente de configurar');
    expect(html).toContain('dato-UTOPIA_LEGAL_NIT');
  });

  it('se ofrece también en inglés', () => {
    idioma.valor = 'en';
    const html = renderToStaticMarkup(<PoliticaPrivacidad responsable={leerResponsable({})} version="v1" />);
    expect(html).toContain('Personal data processing policy');
    expect(html).toContain('Not configured yet');
  });
});

describe('afirmaciones públicas', () => {
  it.each(['es', 'en'] as const)('%s: la portada no promete lo que no se ha demostrado', (l) => {
    idioma.valor = l;
    const html = renderToStaticMarkup(<Home />);
    expect(html).not.toMatch(/extremo a extremo|end-to-end/i);
    expect(html).not.toMatch(/exclusivamente a partir de|exclusively from/i);
    expect(html).not.toMatch(/Cumplimos con la Ley 1581/);
    expect(html).toContain('href="/privacidad"');
  });

  it('la tabla de la portada se rotula como ejemplo ficticio y sus totales suman', () => {
    const html = renderToStaticMarkup(<Home />);
    expect(html).toContain('Ejemplo con datos ficticios');
    for (const cifra of ['70.600.000', '40.700.000', '29.900.000', '7.700.000']) expect(html).toContain(cifra);
  });
});
