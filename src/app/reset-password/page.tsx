'use client';

/**
 * /reset-password — crea la nueva contraseña con el token del enlace.
 *
 * BetterAuth redirige aquí con ?token=… (redirectTo del request). Sin token
 * válido la página lo dice claramente. El submit llama
 * authClient.resetPassword({ newPassword, token }).
 *
 * useSearchParams exige un boundary de Suspense en Next 16 (mismo patrón
 * que /login).
 */

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { describeAuthError } from '@/app/login/errores';
import { AccessPage, AccessTitle, Field } from '@/components/layout/AccessPage';
import { ENLACE, ENLACE_PRIMARIO } from '@/components/privacy/estilos';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { authClient } from '@/lib/auth/client';

const TEXTS = {
  es: {
    title: 'Contraseña nueva',
    lead: 'Use una que no repita en otros servicios.',
    password: 'Contraseña nueva',
    passwordHint: 'Mínimo 8 caracteres.',
    confirm: 'Repita la contraseña',
    mismatch: 'Las dos contraseñas no coinciden. Escríbalas de nuevo.',
    save: 'Guardar contraseña',
    saving: 'Guardando…',
    saved: 'Contraseña guardada',
    savedNext: 'Ya puede entrar con su contraseña nueva.',
    badLink: 'El enlace no es válido',
    badLinkWhy: 'Está incompleto o ya venció. Pida uno nuevo para cambiar su contraseña.',
    newLink: 'Pedir otro enlace',
    signIn: 'Entrar',
    back: 'Volver a entrar',
  },
  en: {
    title: 'New password',
    lead: 'Use one you do not use for other services.',
    password: 'New password',
    passwordHint: 'At least 8 characters.',
    confirm: 'Repeat the password',
    mismatch: 'The two passwords do not match. Enter them again.',
    save: 'Save password',
    saving: 'Saving…',
    saved: 'Password saved',
    savedNext: 'You can now sign in with your new password.',
    badLink: 'The link is not valid',
    badLinkWhy: 'It is incomplete or has expired. Request a new one to change your password.',
    newLink: 'Request another link',
    signIn: 'Sign in',
    back: 'Back to sign in',
  },
} as const;

function ResetPasswordForm() {
  const { language } = useLanguage();
  const t = TEXTS[language];
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!token) {
    return (
      <>
        <AccessTitle title={t.badLink}>{t.badLinkWhy}</AccessTitle>
        <Link href="/forgot-password" className={`mt-8 ${ENLACE_PRIMARIO}`}>{t.newLink}</Link>
      </>
    );
  }

  if (done) {
    return (
      <div role="status">
        <AccessTitle title={t.saved}>{t.savedNext}</AccessTitle>
        <Button size="lg" onClick={() => router.push('/login')} className="mt-8">{t.signIn}</Button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError(t.mismatch);
      return;
    }
    setLoading(true);
    setError(null);
    const { error: err } = await authClient.resetPassword({
      newPassword: password,
      token,
    });
    setLoading(false);
    if (err) {
      setError(describeAuthError(err, 'reset', language));
      return;
    }
    setDone(true);
  };

  return (
    <>
      <AccessTitle title={t.title}>{t.lead}</AccessTitle>
      <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5">
        <Field
          id="rp-password"
          type="password"
          label={t.password}
          hint={t.passwordHint}
          value={password}
          onValue={setPassword}
          autoComplete="new-password"
          minLength={8}
          required
        />
        <Field
          id="rp-confirm"
          type="password"
          label={t.confirm}
          value={confirm}
          onValue={setConfirm}
          autoComplete="new-password"
          minLength={8}
          required
        />
        <div role="alert" className="text-sm font-medium text-danger empty:-mt-5">
          {error}
        </div>
        <Button type="submit" size="lg" loading={loading} className="w-full">
          {loading ? t.saving : t.save}
        </Button>
      </form>
    </>
  );
}

export default function ResetPasswordPage() {
  const t = TEXTS[useLanguage().language];
  return (
    <AccessPage>
      <Suspense fallback={null}>
        <ResetPasswordForm />
      </Suspense>
      <p className="mt-8 border-t border-n-200 pt-5 text-sm">
        <Link href="/login" className={`inline-flex min-h-10 items-center ${ENLACE}`}>{t.back}</Link>
      </p>
    </AccessPage>
  );
}
