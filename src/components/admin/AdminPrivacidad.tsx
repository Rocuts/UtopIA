'use client';

/**
 * /admin/privacidad — vencimientos de solicitudes de titulares (Ley 1581).
 *
 * La autoridad es /api/admin/privacidad (header x-admin-token). El token vive
 * sólo en memoria: al recargar se vuelve a pedir.
 */

import { useCallback, useEffect, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { CAMPO as CAMPO_BASE, FOCO } from '@/components/privacy/estilos';
import type { AccionAdmin, SolicitudAdmin } from '@/lib/privacy/solicitudes';
import { AdminGate } from './AdminGate';

const RUTA = '/api/admin/privacidad';
const TIPOS: Record<string, string> = {
  consulta: 'Consulta',
  reclamo: 'Reclamo',
  revocatoria: 'Revocatoria',
  supresion: 'Supresión',
};
const ESTADOS: Record<string, string> = {
  radicada: 'Radicada',
  en_tramite: 'En trámite',
  respondida: 'Respondida',
};
const CAMPO = `${CAMPO_BASE} py-2`;

function plazo(s: SolicitudAdmin): { texto: string; clase: string } {
  if (s.diasHabilesRestantes === null) return { texto: 'Cerrada', clase: 'text-n-700' };
  if (s.vencida) return { texto: `Vencida hace ${-s.diasHabilesRestantes} días hábiles`, clase: 'text-danger font-semibold' };
  if (s.diasHabilesRestantes === 0) return { texto: 'Vence hoy', clase: 'text-danger font-semibold' };
  return { texto: `Faltan ${s.diasHabilesRestantes} días hábiles`, clase: 'text-n-800' };
}

export function AdminPrivacidad() {
  const [token, setToken] = useState<string | null>(null);
  return token ? <Lista token={token} /> : <AdminGate title="Solicitudes de datos personales" onAuth={setToken} />;
}

function Lista({ token }: { token: string }) {
  const [solicitudes, setSolicitudes] = useState<SolicitudAdmin[] | null>(null);
  const [todas, setTodas] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const res = await fetch(`${RUTA}${todas ? '?todas=1' : ''}`, {
        headers: { 'x-admin-token': token },
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(String(res.status));
      setSolicitudes((await res.json()).solicitudes);
      setError(null);
    } catch {
      setError('No se pudo consultar la lista. Recargue la página.');
    }
  }, [token, todas]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga desde la API
    void cargar();
  }, [cargar]);

  return (
    <main data-lenis-prevent className="min-h-screen bg-n-0 px-5 pt-8 pb-20 md:px-9">
      <div className="mx-auto max-w-5xl">
        <h1 className="font-heading text-4xl leading-tight text-n-1000">Solicitudes de datos personales</h1>
        <p className="mt-3 max-w-[70ch] text-md leading-normal text-n-700">
          Consultas: 10 días hábiles. Reclamos, revocatorias y supresiones: 15. Ordenadas por vencimiento. La
          respuesta queda visible para el titular en Ajustes; la plataforma no le envía un correo.
        </p>
        <label className="mt-5 flex min-h-10 w-fit cursor-pointer items-center gap-2 text-sm text-n-800">
          <input
            type="checkbox"
            checked={todas}
            onChange={(e) => setTodas(e.target.checked)}
            className={`h-4 w-4 accent-gold-600 ${FOCO}`}
          />
          Incluir las respondidas
        </label>
        <div role="alert" className="mt-3 text-sm text-danger">
          {error}
        </div>
        {solicitudes === null ? (
          !error && <p className="mt-6 text-sm text-n-700">Consultando…</p>
        ) : solicitudes.length === 0 ? (
          <p className="mt-6 text-sm text-n-700">No hay solicitudes pendientes.</p>
        ) : (
          <ul className="mt-6 divide-y divide-n-200 border-t border-b border-t-n-900 border-b-n-200">
            {solicitudes.map((s) => (
              <Fila key={s.id} s={s} token={token} onCambio={cargar} />
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}

function Fila({ s, token, onCambio }: { s: SolicitudAdmin; token: string; onCambio: () => Promise<void> }) {
  const [forma, setForma] = useState<'responder' | 'prorrogar' | null>(null);
  const [texto, setTexto] = useState('');
  const [hasta, setHasta] = useState(s.prorrogaMaxima);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = plazo(s);

  async function enviar(cambio: AccionAdmin) {
    setOcupado(true);
    setError(null);
    try {
      const res = await fetch(RUTA, {
        method: 'PATCH',
        headers: { 'x-admin-token': token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: s.id, ...cambio }),
      });
      if (!res.ok) {
        const cuerpo = await res.json().catch(() => ({}));
        setError(cuerpo.message ?? 'No se guardó el cambio. Inténtelo de nuevo.');
        return;
      }
      setForma(null);
      setTexto('');
      await onCambio();
    } catch {
      setError('No se guardó el cambio. Revise la conexión e inténtelo de nuevo.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <li className="py-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-semibold text-n-1000">
          {TIPOS[s.tipo]} {s.radicado}{' '}
          <span className="font-normal text-n-700">{ESTADOS[s.estado]}</span>
        </h2>
        <p className={p.clase}>
          {p.texto} <span className="font-normal text-n-700">(límite {s.limite})</span>
        </p>
      </div>
      <p className="mt-1 text-n-700">
        {s.titularNombre ?? 'Sin nombre'}, {s.titularCorreo}
      </p>
      <p className="mt-2 max-w-[80ch] whitespace-pre-line text-n-800">{s.descripcion}</p>
      {s.prorrogaMotivo && <p className="mt-2 text-n-700">Prórroga: {s.prorrogaMotivo}</p>}
      {s.respuesta && <p className="mt-2 whitespace-pre-line text-n-800">Respuesta: {s.respuesta}</p>}

      {s.estado !== 'respondida' && (
        <div className="mt-3 flex flex-wrap gap-2">
          {s.estado === 'radicada' && (
            <Button variant="secondary" loading={ocupado} onClick={() => void enviar({ accion: 'tramitar' })}>
              Marcar en trámite
            </Button>
          )}
          <Button variant="secondary" onClick={() => setForma('responder')}>
            Responder
          </Button>
          {!s.prorrogaHasta && !s.vencida && (
            <Button variant="secondary" onClick={() => setForma('prorrogar')}>
              Prorrogar
            </Button>
          )}
        </div>
      )}
      {forma && (
        <form
          className="mt-3 max-w-xl space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void enviar(
              forma === 'responder'
                ? { accion: 'responder', respuesta: texto }
                : { accion: 'prorrogar', hasta, motivo: texto },
            );
          }}
        >
          {forma === 'prorrogar' && (
            <label className="block font-medium text-n-1000">
              Nueva fecha, hasta el {s.prorrogaMaxima}
              <input
                type="date"
                required
                min={s.venceEl}
                max={s.prorrogaMaxima}
                value={hasta}
                onChange={(e) => setHasta(e.target.value)}
                className={`${CAMPO} mt-1.5`}
              />
            </label>
          )}
          <label className="block font-medium text-n-1000">
            {forma === 'responder' ? 'Respuesta al titular' : 'Motivo que verá el titular'}
            <textarea
              required
              minLength={10}
              rows={4}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className={`${CAMPO} mt-1.5 font-normal`}
            />
          </label>
          <div className="flex gap-2">
            <Button type="submit" loading={ocupado}>
              Guardar
            </Button>
            <Button type="button" variant="ghost" onClick={() => setForma(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
      <div role="alert" className="mt-2 text-danger">
        {error}
      </div>
    </li>
  );
}
