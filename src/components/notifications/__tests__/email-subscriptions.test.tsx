import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const state = vi.hoisted(() => ({ lang: 'es' as 'es' | 'en' }));
vi.mock('@/context/LanguageContext', async () => {
  const { dict } = await vi.importActual<typeof import('@/lib/i18n/dictionaries')>('@/lib/i18n/dictionaries');
  return { useLanguage: () => ({ language: state.lang, t: dict[state.lang], setLanguage: () => {} }) };
});

import type { EmailSubscription, EmailSubscriptionList } from '@/lib/notifications/subscription-events';
import { MAX_SUBSCRIPTIONS } from '@/lib/notifications/subscriptions';
import { dict } from '@/lib/i18n/dictionaries';
import { errorCode, eventOptions, formIssue, requestSubscription } from '../email-subscriptions';
import { EmailSubscriptionsView } from '../EmailSubscriptions';

const sub = (over: Partial<EmailSubscription> = {}): EmailSubscription => ({
  id: 's1',
  email: 'contador@empresa.test',
  events: ['period.locked'],
  confirmed: true,
  ...over,
});
const list = (over: Partial<EmailSubscriptionList> = {}): EmailSubscriptionList => ({
  items: [],
  delivery: true,
  events: ['period.locked', 'period.locked.with_warnings', 'anomaly.detected'],
  ...over,
});
const render = (data: EmailSubscriptionList) =>
  renderToStaticMarkup(<EmailSubscriptionsView status="ready" data={data} />);

afterEach(() => {
  state.lang = 'es';
  vi.unstubAllGlobals();
});

describe('avisos por correo', () => {
  it('sin envío configurado lo dice y no ofrece mandar la confirmación', () => {
    const html = render(list({ delivery: false, items: [sub({ confirmed: false })] }));
    expect(html).toContain('todavía no puede enviar correos');
    expect(html).toContain('Falta que confirme');
    expect(html).not.toContain('Enviar confirmación');
  });

  it('sin procesos activos no deja agregar correos y lo explica', () => {
    const html = render(list({ events: [] }));
    expect(html).toContain('hoy no sale ningún correo');
    expect(html).not.toContain('Agregar correo');
  });

  it('lista los avisos con palabras, no con llaves técnicas', () => {
    const html = render(list({ items: [sub({ events: ['period.locked', 'anomaly.detected'] })] }));
    expect(html).toContain('Cierre sin salvedades, Hallazgos en los asientos');
    expect(html).toContain('Confirmado');
    expect(html).not.toContain('anomaly.detected');
    expect(html).not.toContain('todavía no puede enviar correos');
  });

  it('sólo a quien falta por confirmar se le puede reenviar la confirmación', () => {
    expect(render(list({ items: [sub()] }))).not.toContain('Enviar confirmación');
    expect(render(list({ items: [sub({ confirmed: false })] }))).toContain('Enviar confirmación');
  });

  it('en inglés', () => {
    state.lang = 'en';
    const html = render(list({ delivery: false }));
    expect(html).toContain('Email notices');
    expect(html).toContain('cannot send email yet');
  });

  it('el formulario ofrece lo que hoy se despacha y conserva lo que la persona ya tenía', () => {
    expect(eventOptions(['period.locked'], null)).toEqual([{ event: 'period.locked', sentNow: true }]);
    expect(eventOptions(['period.locked'], sub({ events: ['anomaly.detected'] }))).toEqual([
      { event: 'period.locked', sentNow: true },
      { event: 'anomaly.detected', sentNow: false },
    ]);
  });

  it('valida correo, repetido y avisos', () => {
    expect(formIssue('sin-arroba', ['period.locked'], [])).toBe('email');
    expect(formIssue(' Contador@Empresa.test ', ['period.locked'], [sub()])).toBe('duplicate');
    expect(formIssue('otra@empresa.test', [], [sub()])).toBe('events');
    expect(formIssue('otra@empresa.test', ['period.locked'], [sub()])).toBeNull();
  });

  it('traduce el código del servidor y nunca muestra uno desconocido', async () => {
    const reply = (status: number, body: unknown) =>
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
    reply(409, { error: 'limit_reached' });
    expect(errorCode(await requestSubscription('a@b.co', []).catch((e) => e))).toBe('limit_reached');
    reply(500, { error: 'internal_error' });
    expect(errorCode(await requestSubscription('a@b.co', []).catch((e) => e))).toBe('unknown');
  });

  it('el tope que se anuncia es el que aplica el servidor', () => {
    for (const lang of ['es', 'en'] as const) {
      expect(dict[lang].elite.alertCenter.subscriptions.errors.limit_reached).toContain(` ${MAX_SUBSCRIPTIONS} `);
    }
  });
});
