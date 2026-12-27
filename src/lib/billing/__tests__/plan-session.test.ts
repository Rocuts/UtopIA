// La facturación decide «hay auth» con la misma fuente que los gates de sesión.
import { afterEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/config', () => ({ auth: { api: { getSession } } }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));

import { getCurrentUserPlan } from '../plan';

afterEach(() => {
  vi.unstubAllEnvs();
  getSession.mockReset();
});

describe('getCurrentUserPlan con billing activo', () => {
  it.each(['BETTER_AUTH_SECRET', 'AUTH_SECRET', 'BETTER_AUTH_SECRETS'])(
    'consulta la sesión cuando el secreto llega por %s',
    async (name) => {
      vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x');
      vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_x');
      vi.stubEnv(name, 'x'.repeat(32));
      getSession.mockResolvedValue(null);
      await expect(getCurrentUserPlan()).resolves.toBe('free');
      expect(getSession).toHaveBeenCalledTimes(1);
    },
  );
});
