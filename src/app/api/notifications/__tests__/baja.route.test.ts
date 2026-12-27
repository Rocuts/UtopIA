import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
const repo = vi.hoisted(() => ({
  findSubscriptionById: vi.fn(async () => ({ id: 'sub-1', workspaceId: 'ws-1' })),
  updateSubscriptionActive: vi.fn(),
}));
vi.mock('@/lib/notifications/repository', () => repo);

import { buildUnsubscribeUrl } from '@/lib/notifications/unsubscribe-token';
import { GET, POST } from '../unsubscribe/route';

const request = (method: string, url = buildUnsubscribeUrl('sub-1', 'https://app.test')) => new NextRequest(url, { method });

describe('baja de avisos desde el correo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('UTOPIA_INTERNAL_SECRET', 'secreto-de-prueba');
  });

  it('abrir el enlace sólo muestra el botón: un filtro de correo no da de baja', async () => {
    const res = await GET(request('GET'));
    expect(await res.text()).toContain('<form method="post">');
    expect(repo.updateSubscriptionActive).not.toHaveBeenCalled();
  });

  it('el botón da la baja', async () => {
    const res = await POST(request('POST'));
    expect(res.status).toBe(200);
    expect(repo.updateSubscriptionActive).toHaveBeenCalledWith('sub-1', 'ws-1', false);
  });

  it('una firma ajena no da de baja', async () => {
    const res = await POST(request('POST', buildUnsubscribeUrl('sub-2', 'https://app.test').replace('id=sub-2', 'id=sub-1')));
    expect(res.status).toBe(400);
    expect(repo.updateSubscriptionActive).not.toHaveBeenCalled();
  });
});
