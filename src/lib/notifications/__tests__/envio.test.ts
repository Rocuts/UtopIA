// ---------------------------------------------------------------------------
// Envío de avisos: confirmación del destinatario, topes, enlaces firmados y
// despacho por suscripción.
// ---------------------------------------------------------------------------
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  send: vi.fn(),
  repo: {
    CONFIRMATION_EVENT: 'subscription.confirmation',
    countConfirmations: vi.fn(),
    checkIdempotency: vi.fn(),
    insertLog: vi.fn(),
    insertLogs: vi.fn(),
    finishLog: vi.fn(),
    getActiveSubscriptions: vi.fn(),
    findSubscriptionById: vi.fn(),
    updateSubscriptionActive: vi.fn(),
  },
}));
vi.mock('@/lib/notifications/repository', () => h.repo);
vi.mock('@/lib/notifications/email/resend-client', () => ({ getResend: () => ({ emails: { send: h.send } }) }));

import { confirmSubscription } from '@/app/avisos/confirmar/actions';
import { dispatchedEvents, isEmailDeliveryReady } from '../availability';
import { DAILY_PER_WORKSPACE, MONTHLY_PER_RECIPIENT, requestConfirmation, safeCompanyName } from '../confirmation';
import { dispatch } from '../dispatch';
import {
  buildConfirmToken,
  buildUnsubscribeToken,
  buildUnsubscribeUrl,
  verifyConfirmToken,
  verifyUnsubscribeToken,
} from '../unsubscribe-token';

const SUB = { id: 'sub-1', workspaceId: 'ws-1', recipientId: 'contador@empresa.test' };

beforeEach(() => {
  for (const fn of Object.values(h.repo)) if (typeof fn !== 'string') fn.mockReset();
  h.repo.countConfirmations.mockResolvedValue(0);
  h.repo.checkIdempotency.mockResolvedValue([]);
  h.repo.insertLog.mockResolvedValue({ id: 'log-1' });
  h.send.mockReset().mockResolvedValue({ data: { id: 'msg-1' }, error: null });
  vi.stubEnv('UTOPIA_ENABLE_NOTIFICATIONS', 'true');
  vi.stubEnv('RESEND_API_KEY', 'prueba');
  vi.stubEnv('NOTIFICATIONS_FROM', 'Avisos <avisos@empresa.test>');
  vi.stubEnv('UTOPIA_INTERNAL_SECRET', 'llave-de-prueba');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.empresa.test/');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('disponibilidad', () => {
  it.each(['UTOPIA_ENABLE_NOTIFICATIONS', 'RESEND_API_KEY', 'NOTIFICATIONS_FROM', 'UTOPIA_INTERNAL_SECRET'])(
    'sin %s no se promete envío',
    (name) => {
      expect(isEmailDeliveryReady()).toBe(true);
      vi.stubEnv(name, '');
      expect(isEmailDeliveryReady()).toBe(false);
    },
  );

  it('sólo ofrece los eventos cuyo proceso está encendido', () => {
    vi.stubEnv('UTOPIA_ENABLE_MONTHLY_CLOSE_WORKFLOW', '');
    vi.stubEnv('UTOPIA_ENABLE_ANOMALY_DETECTION', 'true');
    expect(dispatchedEvents()).toEqual(['anomaly.detected']);
    vi.stubEnv('UTOPIA_ENABLE_MONTHLY_CLOSE_WORKFLOW', 'true');
    expect(dispatchedEvents()).toEqual(['period.locked', 'period.locked.with_warnings', 'anomaly.detected']);
  });
});

describe('enlaces firmados', () => {
  it('el de baja apunta al dominio configurado y no sirve para confirmar', () => {
    expect(buildUnsubscribeUrl('sub-1')).toMatch(/^https:\/\/app\.empresa\.test\/api\/notifications\/unsubscribe\?/);
    const token = buildUnsubscribeToken('sub-1');
    expect(verifyUnsubscribeToken('sub-1', token)).toBe(true);
    expect(verifyConfirmToken('sub-1', token)).toBe(false);
  });

  it('el de confirmación vence, no se transfiere y no admite otra fecha', () => {
    const now = Date.now();
    const token = buildConfirmToken('sub-1', now);
    expect(verifyConfirmToken('sub-1', token, now)).toBe(true);
    expect(verifyConfirmToken('sub-2', token, now)).toBe(false);
    expect(verifyConfirmToken('sub-1', token, now + 8 * 86_400_000)).toBe(false);
    const [expires, mac] = token.split('.');
    expect(verifyConfirmToken('sub-1', `${Number(expires) + 86_400_000}.${mac}`, now)).toBe(false);
    expect(verifyUnsubscribeToken('sub-1', token)).toBe(false);
  });
});

describe('correo de confirmación', () => {
  it('reserva el envío del día, lo manda y lo deja en la bitácora', async () => {
    expect(await requestConfirmation(SUB, 'Empresa S.A.S.')).toBe('sent');
    expect(h.repo.insertLog.mock.calls[0][0]).toMatchObject({ workspaceId: 'ws-1', status: 'pending' });
    const mail = h.send.mock.calls[0][0];
    expect(mail.to).toBe(SUB.recipientId);
    expect(mail.html).toContain('Empresa S.A.S.');
    expect(mail.html).toContain('https://app.empresa.test/avisos/confirmar?');
    expect(h.repo.finishLog).toHaveBeenCalledWith('log-1', { status: 'sent', providerMessageId: 'msg-1' });
  });

  it('una al día por suscripción', async () => {
    h.repo.insertLog.mockResolvedValue(null);
    expect(await requestConfirmation(SUB, null)).toBe('already_sent');
    expect(h.send).not.toHaveBeenCalled();
  });

  it.each([
    ['por empresa', 'workspaceId', DAILY_PER_WORKSPACE],
    ['por destinatario', 'recipientId', MONTHLY_PER_RECIPIENT],
  ])('respeta el tope %s', async (_n, key, max) => {
    h.repo.countConfirmations.mockImplementation(async (f: object) => (key in f ? max : 0));
    expect(await requestConfirmation(SUB, null)).toBe('limited');
    expect(h.repo.insertLog).not.toHaveBeenCalled();
    expect(h.send).not.toHaveBeenCalled();
  });

  it('sin envío configurado no reserva ni escribe', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    expect(await requestConfirmation(SUB, null)).toBe('unavailable');
    expect(h.repo.insertLog).not.toHaveBeenCalled();
  });

  it('el rechazo del proveedor se informa y suelta la reserva', async () => {
    h.send.mockResolvedValue({ data: null, error: { message: 'rechazado' } });
    expect(await requestConfirmation(SUB, null)).toBe('failed');
    expect(h.repo.finishLog).toHaveBeenCalledWith('log-1', expect.objectContaining({ status: 'failed', idempotencyKey: null }));
  });

  it('el nombre de la empresa no puede llevar enlaces ni marcas', () => {
    expect(safeCompanyName('Comercial Díaz & Hijos S.A.S.')).toBe('Comercial Díaz & Hijos S.A.S.');
    expect(safeCompanyName('<b>Gane</b> en https://malo.test/x')).not.toMatch(/[<>/:]|\.\w{2,}/);
    expect(safeCompanyName('x'.repeat(500))).toHaveLength(80);
    expect(safeCompanyName('  ')).toBeNull();
  });
});

describe('página de confirmación', () => {
  const form = (id: string, token: string) => {
    const f = new FormData();
    f.set('id', id);
    f.set('token', token);
    return f;
  };

  it('activa con la firma válida', async () => {
    h.repo.findSubscriptionById.mockResolvedValue({ ...SUB, active: false, events: ['period.locked'] });
    expect(await confirmSubscription('ready', form(SUB.id, buildConfirmToken(SUB.id)))).toBe('confirmed');
    expect(h.repo.updateSubscriptionActive).toHaveBeenCalledWith(SUB.id, SUB.workspaceId, true);
  });

  it('no toca la base con una firma ajena, ni revive una suscripción quitada', async () => {
    expect(await confirmSubscription('ready', form(SUB.id, buildConfirmToken('otra')))).toBe('invalid');
    expect(h.repo.findSubscriptionById).not.toHaveBeenCalled();
    h.repo.findSubscriptionById.mockResolvedValue({ ...SUB, active: false, events: [] });
    expect(await confirmSubscription('ready', form(SUB.id, buildConfirmToken(SUB.id)))).toBe('invalid');
    expect(h.repo.updateSubscriptionActive).not.toHaveBeenCalled();
  });
});

describe('despacho', () => {
  const input = {
    workspaceId: 'ws-1',
    event: 'anomaly.detected' as const,
    idempotencyKey: 'corrida',
    payload: {
      workspaceName: 'Empresa',
      periodLabel: '2026-08',
      anomalyKind: 'k',
      description: 'd',
      severity: 'high' as const,
      reviewUrl: 'https://app.empresa.test/x',
    },
  };
  const subs = [
    { ...SUB, id: 'a', channel: 'email' },
    { ...SUB, id: 'b', channel: 'email', recipientId: 'otro@empresa.test' },
  ];

  it('al repetir una corrida sólo escribe a quien falta', async () => {
    h.repo.getActiveSubscriptions.mockResolvedValue(subs);
    h.repo.checkIdempotency.mockResolvedValue([{ idempotencyKey: 'corrida:a' }]);
    const res = await dispatch(input);
    expect(h.repo.checkIdempotency).toHaveBeenCalledWith('ws-1', ['corrida:a', 'corrida:b']);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.send.mock.calls[0][0].to).toBe('otro@empresa.test');
    expect(h.send.mock.calls[0][0].html).toContain('/api/notifications/unsubscribe?');
    expect(res).toMatchObject({ sent: 1, skipped: 1 });
  });

  it('un rechazo del proveedor cuenta como fallo, no como enviado', async () => {
    h.repo.getActiveSubscriptions.mockResolvedValue([subs[0]]);
    h.send.mockResolvedValue({ data: null, error: { message: 'dominio sin verificar' } });
    const res = await dispatch(input);
    expect(res).toMatchObject({ sent: 0, failed: 1 });
    expect(h.repo.insertLogs.mock.calls[0][0][0]).toMatchObject({ status: 'failed', errorMessage: 'dominio sin verificar' });
  });
});
