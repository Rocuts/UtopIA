'use client';

import { useState } from 'react';
import { AccessPage, AccessTitle, Field } from '@/components/layout/AccessPage';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';

const TEXTOS = {
  es: {
    titulo: 'Entrar',
    intro: 'Escriba la clave que le dieron para probar 1+1.',
    clave: 'Clave de acceso',
    entrar: 'Entrar',
    entrando: 'Entrando…',
    guarda: 'En esta versión de pruebas los informes y las consultas se guardan sólo en este navegador. Si borra sus datos o cambia de equipo, no se pueden recuperar.',
    incorrecta: 'La clave no es correcta.',
    intentos: 'Demasiados intentos. Espere un minuto y vuelva a probar.',
    fallo: 'No se pudo comprobar la clave. Revise la conexión y vuelva a intentarlo.',
    faltaTitulo: 'Falta configurar la entrada',
    sin_clave: 'La aplicación no tiene base de datos ni clave de acceso. El administrador debe definir UTOPIA_CLAVE_ACCESO en el servidor y volver a publicar.',
    corta: 'La clave de acceso es demasiado corta. El administrador debe usar una de 12 caracteres o más y volver a publicar.',
  },
  en: {
    titulo: 'Sign in',
    intro: 'Enter the key you were given to try 1+1.',
    clave: 'Access key',
    entrar: 'Sign in',
    entrando: 'Signing in…',
    guarda: 'In this trial version, reports and consultations are saved only in this browser. If you clear its data or switch devices, they cannot be recovered.',
    incorrecta: 'That key is not correct.',
    intentos: 'Too many attempts. Wait a minute and try again.',
    fallo: 'The key could not be checked. Check your connection and try again.',
    faltaTitulo: 'Access is not set up yet',
    sin_clave: 'The app has no database and no access key. The administrator must set UTOPIA_CLAVE_ACCESO on the server and publish again.',
    corta: 'The access key is too short. The administrator must use one with 12 characters or more and publish again.',
  },
} as const;

export function FormularioAcceso({ destino, falta }: { destino: string; falta: 'sin_clave' | 'corta' | null }) {
  const t = TEXTOS[useLanguage().language];
  const [clave, setClave] = useState('');
  const [error, setError] = useState<'incorrecta' | 'intentos' | 'fallo' | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    const res = await fetch('/api/acceso', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clave }),
    }).catch(() => null);
    if (res?.ok) {
      // Navegación completa: el proxy debe ver el pase recién guardado.
      window.location.assign(destino);
      return;
    }
    setError(res?.status === 401 ? 'incorrecta' : res?.status === 429 ? 'intentos' : 'fallo');
    setEnviando(false);
  }

  if (falta) {
    return (
      <AccessPage>
        <AccessTitle title={t.faltaTitulo}>{t[falta]}</AccessTitle>
      </AccessPage>
    );
  }

  return (
    <AccessPage>
      <AccessTitle title={t.titulo}>{t.intro}</AccessTitle>
      <form onSubmit={entrar} className="mt-8 flex flex-col gap-5">
        <Field
          id="clave-acceso"
          type="password"
          label={t.clave}
          value={clave}
          onValue={setClave}
          autoComplete="current-password"
          autoFocus
          required
        />
        <div role="alert" id="acceso-error" className="text-sm font-medium text-danger empty:-mt-5">
          {error && t[error]}
        </div>
        <Button type="submit" size="lg" loading={enviando} aria-describedby="acceso-error" className="w-full">
          {enviando ? t.entrando : t.entrar}
        </Button>
      </form>
      <p className="mt-8 border-t border-n-200 pt-5 text-sm leading-normal text-n-700">{t.guarda}</p>
    </AccessPage>
  );
}
