'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { controlClass, Field, LinkButton, Notice } from '@/components/workspace/accounting/ui';
import { useLanguage } from '@/context/LanguageContext';
import { authClient } from '@/lib/auth/client';
import { DataRows, Section } from '../Section';

export function SecuritySection() {
  const { t, language } = useLanguage();
  const s = t.workspace.settings;
  const { data: session, isPending } = authClient.useSession();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  if (!session) {
    return (
      <Section title={s.navSecurity} desc={isPending ? undefined : s.securityAnonymous}>
        {isPending ? (
          <p role="status" className="text-sm text-n-700">{s.securityLoading}</p>
        ) : (
          <LinkButton href="/login" variant="primary">{s.signIn}</LinkButton>
        )}
      </Section>
    );
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    const { error } = await authClient.changePassword({
      currentPassword,
      newPassword,
      revokeOtherSessions: true,
    });
    setSaving(false);
    if (error) {
      setMessage({ ok: false, text: error.message ?? s.passwordError });
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setMessage({ ok: true, text: s.passwordOk });
  }

  async function handleSignOut() {
    setSigningOut(true);
    await authClient.signOut();
    // Recarga completa a propósito: descarta el estado de la sesión cerrada.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = '/login';
  }

  return (
    <>
      <Section title={s.sessionTitle}>
        <DataRows
          rows={[
            { key: 'cuenta', label: s.sessionAccount, value: session.user.email },
            {
              key: 'expira',
              label: s.sessionExpires,
              value: new Date(session.session.expiresAt).toLocaleDateString(language === 'es' ? 'es-CO' : 'en-US', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              }),
            },
          ]}
        />
        <Button className="mt-4" variant="secondary" loading={signingOut} onClick={() => void handleSignOut()}>
          {s.signOut}
        </Button>
      </Section>
      <Section title={s.passwordTitle} desc={s.passwordDesc}>
        <form onSubmit={handleChangePassword} className="max-w-sm space-y-4">
          <Field label={s.passwordCurrent} htmlFor="password-current">
            <input
              id="password-current"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className={controlClass}
            />
          </Field>
          <Field label={s.passwordNew} htmlFor="password-new" hint={s.passwordHint}>
            <input
              id="password-new"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={controlClass}
            />
          </Field>
          {message &&
            (message.ok ? (
              <p role="status" className="text-sm text-n-1000">{message.text}</p>
            ) : (
              <Notice alert>{message.text}</Notice>
            ))}
          <Button type="submit" loading={saving}>{s.passwordUpdate}</Button>
        </form>
      </Section>
    </>
  );
}
