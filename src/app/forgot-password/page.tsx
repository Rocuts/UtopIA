'use client';

/**
 * /forgot-password — solicitud de restablecimiento de contraseña.
 *
 * Flujo BetterAuth: authClient.requestPasswordReset({ email, redirectTo })
 * → el servidor envía el enlace vía Resend (config.ts sendResetPassword).
 *
 * Honestidad: better-auth 1.6.x TRAGA los errores del hook sendResetPassword
 * (runInBackgroundOrAwait hace catch sin re-throw) y responde status:true
 * aunque el email nunca salga — el `if (err)` del cliente jamás se entera.
 * Por eso la página consulta GET /api/system/capabilities ANTES de mostrar
 * el formulario: sin entrega de email configurada se muestra el estado
 * "no disponible" en vez de un "Revise su correo" falso.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { describeAuthError } from '@/app/login/errores';
import { AccessPage, AccessTitle, Field } from '@/components/layout/AccessPage';
import { ENLACE } from '@/components/privacy/estilos';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { authClient } from '@/lib/auth/client';

const TEXTS = {
  es: {
    title: 'Recuperar la contraseña',
    lead: 'Escriba el correo de su cuenta. Le enviaremos un enlace para crear una contraseña nueva.',
    email: 'Correo electrónico',
    send: 'Enviar enlace',
    sending: 'Enviando…',
    checking: 'Consultando el servicio de correo…',
    sent: 'Revise su correo',
    sentTo: (email: string) =>
      `Si hay una cuenta con ${email}, le enviamos un enlace para crear una contraseña nueva. El enlace vence pronto.`,
    unavailable: 'No se puede recuperar la contraseña por correo',
    unavailableWhy: 'El envío de correos no está configurado. Pida al administrador que restablezca su contraseña.',
    back: 'Volver a entrar',
  },
  en: {
    title: 'Reset your password',
    lead: 'Enter your account email. We will send you a link to create a new password.',
    email: 'Email',
    send: 'Send link',
    sending: 'Sending…',
    checking: 'Checking the email service…',
    sent: 'Check your email',
    sentTo: (email: string) =>
      `If there is an account for ${email}, we sent a link to create a new password. The link expires soon.`,
    unavailable: 'The password cannot be reset by email',
    unavailableWhy: 'Email delivery is not configured. Ask the administrator to reset your password.',
    back: 'Back to sign in',
  },
} as const;

export default function ForgotPasswordPage() {
  const { language } = useLanguage();
  const t = TEXTS[language];
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** null = consultando; true/false = capacidad real de entrega de email. */
  const [emailDelivery, setEmailDelivery] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/system/capabilities');
        const json = (await res.json()) as { emailDelivery?: boolean };
        if (!cancelled) setEmailDelivery(Boolean(json.emailDelivery));
      } catch {
        // Si ni la consulta funciona, no prometemos nada.
        if (!cancelled) setEmailDelivery(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error: err } = await authClient.requestPasswordReset({
      email,
      redirectTo: '/reset-password',
    });
    setLoading(false);
    if (err) {
      setError(
        err.message?.includes('email_delivery')
          ? t.unavailableWhy
          : describeAuthError(err, 'recover', language),
      );
      return;
    }
    setSent(true);
  };

  return (
    <AccessPage>
      {emailDelivery === false ? (
        <AccessTitle title={t.unavailable}>{t.unavailableWhy}</AccessTitle>
      ) : sent ? (
        <div role="status">
          <AccessTitle title={t.sent}>{t.sentTo(email)}</AccessTitle>
        </div>
      ) : (
        <>
          <AccessTitle title={t.title}>{t.lead}</AccessTitle>
          <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5">
            <Field
              id="fp-email"
              type="email"
              label={t.email}
              value={email}
              onValue={setEmail}
              autoComplete="email"
              required
            />
            <div role="alert" className="text-sm font-medium text-danger empty:-mt-5">
              {error}
            </div>
            <Button type="submit" size="lg" loading={loading} disabled={emailDelivery !== true} className="w-full">
              {loading ? t.sending : emailDelivery === null ? t.checking : t.send}
            </Button>
          </form>
        </>
      )}
      <p className="mt-8 border-t border-n-200 pt-5 text-sm">
        <Link href="/login" className={`inline-flex min-h-10 items-center ${ENLACE}`}>{t.back}</Link>
      </p>
    </AccessPage>
  );
}
