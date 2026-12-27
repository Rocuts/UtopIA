'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { authClient } from '@/lib/auth/client';
import { AccessPage, AccessTitle, Field } from '@/components/layout/AccessPage';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { CasillaAutorizacion } from '@/components/privacy/CasillaAutorizacion';
import { PasoAutorizacion } from '@/components/privacy/PasoAutorizacion';
import { ENLACE, FOCO } from '@/components/privacy/estilos';
import { autorizar, ErrorPrivacidad, estadoAutorizacion, versionVigente } from '@/lib/privacy/cliente';
import { describeAuthError } from './errores';

const TEXTS = {
  es: {
    signIn: 'Entrar',
    signUp: 'Crear cuenta',
    enabledOnly: 'Por ahora sólo pueden registrarse los correos que habilita el administrador.',
    name: 'Nombre completo',
    email: 'Correo electrónico',
    password: 'Contraseña',
    passwordHint: 'Mínimo 8 caracteres.',
    remember: 'Mantener la sesión abierta',
    forgot: '¿Olvidó su contraseña?',
    signingIn: 'Entrando…',
    signingUp: 'Creando la cuenta…',
    noAccount: '¿No tiene cuenta?',
    hasAccount: '¿Ya tiene cuenta?',
  },
  en: {
    signIn: 'Sign in',
    signUp: 'Create account',
    enabledOnly: 'For now, only emails enabled by the administrator can register.',
    name: 'Full name',
    email: 'Email',
    password: 'Password',
    passwordHint: 'At least 8 characters.',
    remember: 'Keep me signed in',
    forgot: 'Forgot your password?',
    signingIn: 'Signing in…',
    signingUp: 'Creating the account…',
    noAccount: 'No account yet?',
    hasAccount: 'Already have an account?',
  },
} as const;

/**
 * Inicio de sesion con credenciales.
 *
 * Vive fuera del componente a proposito: `rememberMe` tenia estado y casilla
 * pero su valor no viajaba a ninguna parte — la casilla no hacia nada. Al
 * extraer la llamada queda cubierta por un test unitario que verifica que el
 * valor SI llega a BetterAuth (`rememberMe` controla si la sesion sobrevive al
 * cierre del navegador; sin el, "Recordarme" era decorativo).
 */
export async function signInWithCredentials(args: {
  email: string;
  password: string;
  rememberMe: boolean;
}) {
  return authClient.signIn.email({
    email: args.email,
    password: args.password,
    rememberMe: args.rememberMe,
  });
}

/** Paso de autorización pendiente antes de entrar al workspace. */
type Pendiente = { canal: 'registro' | 'ingreso'; version: string | null; actualizada?: boolean };

function LoginContent() {
  const router = useRouter();
  const { language } = useLanguage();
  const searchParams = useSearchParams();
  // Reject external URLs — parse with URL() so parser differentials can't bypass.
  // Control characters stripped first since they confuse URL parsers.
  const rawNext = (searchParams.get('next') ?? '/workspace').replace(/[\t\n\r]/g, '');
  let next = '/workspace';
  try {
    const parsed = new URL(rawNext, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
    if (parsed.origin === (typeof window !== 'undefined' ? window.location.origin : 'http://localhost')) {
      next = parsed.pathname + parsed.search + parsed.hash;
    }
  } catch {
    // malformed URL — keep default
  }

  // ?mode=signup abre directo en "Crear cuenta" (p. ej. desde /signup).
  const [mode, setMode] = useState<'login' | 'signup'>(
    searchParams.get('mode') === 'signup' ? 'signup' : 'login',
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Autorización de datos: sin marcar por defecto y sólo exigida al registrarse.
  const [autoriza, setAutoriza] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState<Pendiente | null>(null);

  // Versión de la política enlazada en la casilla. Si no carga aquí, se vuelve a
  // pedir al guardar.
  useEffect(() => {
    if (mode !== 'signup') return;
    let vigente = true;
    versionVigente()
      .then((v) => vigente && setVersion(v))
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, [mode]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (mode === 'signup') {
      const { error: err } = await authClient.signUp.email({ email, password, name });
      if (err) {
        setError(describeAuthError(err, 'signup', language));
        setLoading(false);
        return;
      }
      // La fecha y la versión las pone el servidor. Si no se guarda, no se
      // continúa en silencio: se muestra el fallo y se reintenta.
      try {
        await autorizar('registro', version ?? (await versionVigente()));
      } catch (err) {
        // Sin la migración no hay dónde guardar la constancia y reintentar no
        // sirve. Se le pedirá en un ingreso posterior, cuando la tabla exista.
        if (err instanceof ErrorPrivacidad && err.codigo === 'almacen_no_disponible') {
          router.push(next);
          return;
        }
        setPendiente({ canal: 'registro', version });
        setLoading(false);
        return;
      }
      router.push(next);
      return;
    }

    const { error: err } = await signInWithCredentials({ email, password, rememberMe });
    if (err) {
      setError(describeAuthError(err, 'login', language));
      setLoading(false);
      return;
    }
    // Usuario existente sin autorización vigente: se le pide, sin bloquearlo. Un
    // fallo al consultar no impide entrar; la pedirá el próximo ingreso.
    const estado = await estadoAutorizacion().catch(() => null);
    if (estado?.pedir) {
      setPendiente({
        canal: 'ingreso',
        version: estado.versionVigente,
        actualizada: estado.estado === 'otorgada',
      });
      setLoading(false);
      return;
    }
    router.push(next);
  }

  const isLogin = mode === 'login';
  const t = TEXTS[language];

  function changeMode() {
    setMode(isLogin ? 'signup' : 'login');
    setError(null);
  }

  return (
    <AccessPage>
      {pendiente ? (
        <PasoAutorizacion
          canal={pendiente.canal}
          version={pendiente.version}
          actualizada={pendiente.actualizada}
          onListo={() => router.push(next)}
          onOmitir={pendiente.canal === 'ingreso' ? () => router.push(next) : undefined}
        />
      ) : (
        <>
          <AccessTitle title={isLogin ? t.signIn : t.signUp}>{isLogin ? null : t.enabledOnly}</AccessTitle>

          <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5">
            {!isLogin && (
              <Field id="login-name" label={t.name} value={name} onValue={setName} autoComplete="name" required />
            )}
            <Field
              id="login-email"
              type="email"
              label={t.email}
              value={email}
              onValue={setEmail}
              autoComplete="email"
              required
            />
            <Field
              id="login-password"
              type="password"
              label={t.password}
              hint={isLogin ? undefined : t.passwordHint}
              value={password}
              onValue={setPassword}
              autoComplete={isLogin ? 'current-password' : 'new-password'}
              required
            />

            {isLogin ? (
              <div className="flex flex-wrap items-center justify-between gap-x-4">
                <label
                  htmlFor="login-remember"
                  className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-n-800"
                >
                  <input
                    id="login-remember"
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className={`h-4 w-4 accent-gold-600 ${FOCO}`}
                  />
                  {t.remember}
                </label>
                <Link href="/forgot-password" className={`inline-flex min-h-10 items-center text-sm ${ENLACE}`}>
                  {t.forgot}
                </Link>
              </div>
            ) : (
              <CasillaAutorizacion
                id="login-autorizacion"
                marcada={autoriza}
                onCambio={setAutoriza}
                idioma={language}
              />
            )}

            {/* La región existe siempre: así el lector de pantalla anuncia el
                error cuando aparece. */}
            <div role="alert" id="login-error" className="text-sm font-medium text-danger empty:-mt-5">
              {error}
            </div>

            <Button type="submit" size="lg" loading={loading} aria-describedby="login-error" className="w-full">
              {loading ? (isLogin ? t.signingIn : t.signingUp) : isLogin ? t.signIn : t.signUp}
            </Button>
          </form>

          <p className="mt-8 border-t border-n-200 pt-5 text-sm text-n-700">
            {isLogin ? t.noAccount : t.hasAccount}{' '}
            <button type="button" onClick={changeMode} className={`min-h-10 ${ENLACE}`}>
              {isLogin ? t.signUp : t.signIn}
            </button>
          </p>
        </>
      )}
    </AccessPage>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginContent />
    </Suspense>
  );
}
