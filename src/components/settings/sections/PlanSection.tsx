'use client';

/**
 * Ajustes › Plan y facturación (@better-auth/stripe).
 *
 *   1. Sin sesión → iniciar sesión.
 *   2. Pagos sin configurar en el despliegue (capabilities.billing=false) →
 *      se dice; todas las funciones siguen disponibles.
 *   3. Pagos activos → plan desde authClient.subscription.list(), cambio por
 *      Stripe Checkout y cancelación por el portal de facturación.
 */

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { LinkButton, Notice } from '@/components/workspace/accounting/ui';
import { useLanguage } from '@/context/LanguageContext';
import { authClient } from '@/lib/auth/client';
import { DataRows, Section } from '../Section';

type SubscriptionInfo = {
  id: string;
  plan: string;
  status: string;
  periodEnd?: string | Date | null;
  cancelAtPeriodEnd?: boolean | null;
};

export function PlanSection() {
  const { t, language } = useLanguage();
  const s = t.workspace.settings;
  const { data: session, isPending } = authClient.useSession();
  const [billingEnabled, setBillingEnabled] = useState<boolean | null>(null);
  const [subs, setSubs] = useState<SubscriptionInfo[] | 'error' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/system/capabilities')
      .then((r) => r.json())
      .then((caps) => {
        if (!cancelled) setBillingEnabled(Boolean(caps?.billing));
      })
      .catch(() => {
        if (!cancelled) setBillingEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!billingEnabled || !session) return;
    let cancelled = false;
    authClient.subscription
      .list()
      .then(({ data, error }) => {
        if (!cancelled) setSubs(error ? 'error' : ((data as SubscriptionInfo[] | null) ?? []));
      })
      .catch(() => {
        if (!cancelled) setSubs('error');
      });
    return () => {
      cancelled = true;
    };
  }, [billingEnabled, session]);

  async function handleUpgrade(plan: 'pro' | 'enterprise') {
    setBusy(plan);
    setMessage(null);
    const { error } = await authClient.subscription.upgrade({
      plan,
      successUrl: '/workspace/settings?billing=success',
      cancelUrl: '/workspace/settings',
    });
    // Sin error, el navegador redirige a Stripe Checkout: no llegamos aquí.
    setBusy(null);
    if (error) setMessage(error.message ?? s.planError);
  }

  async function handleCancel() {
    setBusy('cancel');
    setMessage(null);
    const { error } = await authClient.subscription.cancel({ returnUrl: '/workspace/settings' });
    setBusy(null);
    if (error) setMessage(error.message ?? s.planError);
  }

  if (isPending || billingEnabled === null || (session && billingEnabled && subs === null)) {
    return (
      <Section title={s.navPlan}>
        <p role="status" className="text-sm text-n-700">{s.planLoading}</p>
      </Section>
    );
  }

  if (!session) {
    return (
      <Section title={s.navPlan} desc={s.planAnonymous}>
        <LinkButton href="/login" variant="primary">{s.signIn}</LinkButton>
      </Section>
    );
  }

  if (!billingEnabled) {
    return (
      <Section title={s.navPlan}>
        <p className="max-w-[62ch] text-sm leading-body text-n-1000">{s.planNotConfigured}</p>
      </Section>
    );
  }

  if (subs === 'error' || subs === null) {
    return (
      <Section title={s.navPlan}>
        <Notice alert>{s.planLoadError}</Notice>
      </Section>
    );
  }

  const active = subs.find((x) => x.status === 'active' || x.status === 'trialing') ?? null;
  const current = active?.plan ?? 'free';
  const names: Record<string, string> = { free: s.planFree, pro: 'Pro', enterprise: 'Enterprise' };

  return (
    <Section title={s.navPlan}>
      <DataRows
        rows={[
          {
            key: 'plan',
            label: s.planCurrent,
            value: `${names[current] ?? current}${active?.status === 'trialing' ? ` ${s.planTrial}` : ''}`,
          },
          ...(active?.periodEnd
            ? [
                {
                  key: 'fecha',
                  label: active.cancelAtPeriodEnd ? s.planEnds : s.planRenews,
                  value: new Date(active.periodEnd).toLocaleDateString(language === 'es' ? 'es-CO' : 'en-US', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  }),
                },
              ]
            : []),
          ...(current !== 'pro' && current !== 'enterprise'
            ? [
                {
                  key: 'pro',
                  label: 'Pro',
                  detail: s.planProDesc,
                  value: (
                    <Button loading={busy === 'pro'} disabled={busy !== null} onClick={() => void handleUpgrade('pro')}>
                      {s.planUpgradePro}
                    </Button>
                  ),
                },
              ]
            : []),
          ...(current !== 'enterprise'
            ? [
                {
                  key: 'enterprise',
                  label: 'Enterprise',
                  detail: s.planEnterpriseDesc,
                  value: (
                    <Button
                      variant="secondary"
                      loading={busy === 'enterprise'}
                      disabled={busy !== null}
                      onClick={() => void handleUpgrade('enterprise')}
                    >
                      {s.planUpgradeEnterprise}
                    </Button>
                  ),
                },
              ]
            : []),
          ...(active
            ? [
                {
                  key: 'cancelar',
                  label: s.planCancel,
                  detail: s.planCancelDesc,
                  value: (
                    <Button
                      variant="secondary"
                      loading={busy === 'cancel'}
                      disabled={busy !== null}
                      onClick={() => void handleCancel()}
                    >
                      {s.planCancel}
                    </Button>
                  ),
                },
              ]
            : []),
        ]}
      />
      {message && (
        <div className="mt-4 max-w-2xl">
          <Notice alert>{message}</Notice>
        </div>
      )}
    </Section>
  );
}
