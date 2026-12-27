'use client';

/**
 * AdminGate — entrada del token de administrador.
 *
 * Verifica el token contra el endpoint real (`/api/admin/activity`) antes de
 * dejar pasar, de modo que un token inválido nunca llega a la pantalla.
 *   - 200 → onAuth(token)
 *   - 401 → token inválido
 *   - 503 → UTOPIA_ADMIN_TOKEN no configurado en el servidor
 */

import { useState, type FormEvent } from 'react';
import { CAMPO, ETIQUETA } from '@/components/privacy/estilos';
import { Button } from '@/components/ui/Button';

export function AdminGate({ title, onAuth }: { title: string; onAuth: (token: string) => void }) {
  const [value, setValue] = useState('');
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = value.trim();
    if (!token) return;
    setChecking(true);
    setMessage('');
    try {
      const res = await fetch('/api/admin/activity?hours=1&limit=1', {
        headers: { 'x-admin-token': token },
        cache: 'no-store',
      });
      if (res.ok) {
        onAuth(token);
        return;
      }
      setMessage(
        res.status === 503
          ? 'La administración está desactivada: falta configurar UTOPIA_ADMIN_TOKEN en el servidor.'
          : res.status === 401
            ? 'El token no es válido. Revise que lo copió completo.'
            : 'El servidor no pudo comprobar el token. Vuelva a intentarlo en unos minutos.',
      );
    } catch {
      setMessage('No hay conexión con el servidor. Vuelva a intentarlo.');
    }
    setChecking(false);
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-[26rem] bg-n-0 px-5 py-16">
      <h1 className="font-heading text-4xl leading-tight text-n-1000">{title}</h1>
      <p className="mt-3 text-md leading-normal text-n-700">Sólo para quien administra la plataforma.</p>
      <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5">
        <div>
          <label htmlFor="admin-token" className={ETIQUETA}>Token de administrador</label>
          <input
            id="admin-token"
            type="password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
            autoComplete="off"
            className={`${CAMPO} mt-2 h-11`}
          />
        </div>
        <div role="alert" className="text-sm font-medium text-danger empty:-mt-5">{message}</div>
        <Button type="submit" size="lg" loading={checking} disabled={!value.trim()} className="w-full">
          {checking ? 'Comprobando…' : 'Entrar'}
        </Button>
      </form>
    </main>
  );
}
