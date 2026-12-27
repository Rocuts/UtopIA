'use client';

/**
 * Ajustes › Privacidad y datos.
 *
 * Autorización, descarga, consultas y reclamos, y supresión (Ley 1581 de 2012).
 * La supresión nunca ocurre con un clic: revisar → solicitar → confirmar con
 * frase escrita. La autoridad es el servidor; aquí sólo se guía el proceso.
 */

import Link from 'next/link';
import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/Button';
import { ENLACE, FOCO } from '@/components/privacy/estilos';
import { useLanguage } from '@/context/LanguageContext';
import { authClient } from '@/lib/auth/client';
import { autorizar, ErrorPrivacidad, estadoAutorizacion, pedir } from '@/lib/privacy/cliente';
import type { EstadoConsentimiento } from '@/lib/privacy/consentimiento';
import { leerDatosNavegador, limpiarNavegador, unirExportacion } from '@/lib/privacy/navegador';
import type { SolicitudTitular } from '@/lib/privacy/solicitudes';
import type { VistaPreviaSupresion } from '@/lib/privacy/supresion';
import { TEXTOS_PRIVACIDAD } from './privacy-textos';

type Textos = (typeof TEXTOS_PRIVACIDAD)['es'];
type Fecha = (valor: string) => string;

/** Rótulo del menú de ajustes. Es un hook porque depende del idioma. */
export function usePrivacyNavLabel(): string {
  return TEXTOS_PRIVACIDAD[useLanguage().language].nav;
}

const CAMPO = `w-full rounded-lg border border-n-300 bg-n-0 px-3 py-2.5 text-sm text-n-1000 placeholder:text-n-500 ${FOCO}`;
const ETIQUETA = 'block text-sm font-medium text-n-1000 mb-1.5';

function Tarjeta({ titulo, desc, children }: { titulo: string; desc?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mb-4 rounded-2xl border border-n-200 bg-n-0 p-6">
      <h2 id={id} className="font-serif-elite text-xl font-medium text-n-1000">
        {titulo}
      </h2>
      {desc && <p className="mt-1 max-w-[62ch] text-sm leading-relaxed text-n-700">{desc}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** Regiones siempre presentes para que el lector de pantalla anuncie el cambio. */
function Mensajes({ aviso, error }: { aviso?: string | null; error?: string | null }) {
  return (
    <>
      <div role="status" className="text-sm text-n-800">
        {aviso && <p className="mt-3">{aviso}</p>}
      </div>
      <div role="alert" className="text-sm text-danger">
        {error && <p className="mt-3">{error}</p>}
      </div>
    </>
  );
}

interface Datos {
  autorizacion: EstadoConsentimiento;
  solicitudes: SolicitudTitular[];
  conCuenta: boolean;
}

export function PrivacySection() {
  const { language } = useLanguage();
  const tx = TEXTOS_PRIVACIDAD[language];
  const [datos, setDatos] = useState<Datos | null>(null);
  const [fallo, setFallo] = useState<'sin_datos' | 'error' | null>(null);

  const cargar = useCallback(async () => {
    try {
      const [autorizacion, s] = await Promise.all([
        estadoAutorizacion(),
        pedir<Omit<Datos, 'autorizacion'>>('/solicitudes'),
      ]);
      setDatos({ autorizacion, ...s });
      setFallo(null);
    } catch (err) {
      setFallo(err instanceof ErrorPrivacidad && err.codigo === 'no_autenticado' ? 'sin_datos' : 'error');
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void cargar();
  }, [cargar]);

  const fecha: Fecha = (valor) =>
    new Date(valor.length === 10 ? `${valor}T12:00:00-05:00` : valor).toLocaleDateString(
      language === 'es' ? 'es-CO' : 'en-US',
      { timeZone: 'America/Bogota', day: 'numeric', month: 'long', year: 'numeric' },
    );

  if (!datos) {
    return (
      <Tarjeta titulo={tx.nav}>
        <p role={fallo === 'error' ? 'alert' : 'status'} className="text-sm text-n-700">
          {fallo === 'sin_datos' ? tx.sinDatos : fallo === 'error' ? tx.errorCarga : tx.cargando}
        </p>
        <Link href="/privacidad" className={`mt-3 inline-block text-sm ${ENLACE}`}>
          {tx.verPolitica}
        </Link>
      </Tarjeta>
    );
  }

  const comun = { tx, fecha, datos, recargar: cargar };
  return (
    <>
      <Autorizacion {...comun} />
      <Descarga tx={tx} />
      <Solicitudes {...comun} />
      <Supresion {...comun} />
    </>
  );
}

interface Comun {
  tx: Textos;
  fecha: Fecha;
  datos: Datos;
  recargar: () => Promise<void>;
}

/** Ejecuta una acción con estado de ocupado y error visible. */
function useAccion(tx: Textos) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function ejecutar(accion: () => Promise<void>, mensajeDeError = tx.errorGeneral) {
    setOcupado(true);
    setError(null);
    try {
      await accion();
    } catch (err) {
      setError(
        err instanceof ErrorPrivacidad && err.codigo === 'suscripcion_activa' ? tx.supSuscripcion : mensajeDeError,
      );
    } finally {
      setOcupado(false);
    }
  }
  return { ocupado, error, ejecutar };
}

function CampoCorreo({ tx, valor, onCambio }: { tx: Textos; valor: string; onCambio: (v: string) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={ETIQUETA}>
        {tx.solCorreo}
      </label>
      <input
        id={id}
        type="email"
        required
        autoComplete="email"
        maxLength={254}
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        className={`${CAMPO} max-w-sm`}
      />
    </div>
  );
}

function Autorizacion({ tx, fecha, datos, recargar }: Comun) {
  const { autorizacion: a, conCuenta } = datos;
  const [revocando, setRevocando] = useState(false);
  const [correo, setCorreo] = useState('');
  const { ocupado, error, ejecutar } = useAccion(tx);

  const detalle =
    a.estado === 'ninguno'
      ? tx.autNinguna
      : a.estado === 'revocada'
        ? tx.autRevocada(fecha(a.fecha!))
        : tx.autOtorgada(fecha(a.fecha!), a.versionRegistrada!);

  return (
    <Tarjeta titulo={tx.autTitulo}>
      <p className="text-sm text-n-800">{detalle}</p>
      {a.estado === 'otorgada' && a.pedir && <p className="mt-1 text-sm text-n-800">{tx.autCambio}</p>}
      <Link href="/privacidad" className={`mt-2 inline-block text-sm ${ENLACE}`}>
        {tx.verPolitica}
      </Link>

      {revocando ? (
        <form
          className="mt-4 space-y-4 rounded-xl border border-n-300 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void ejecutar(async () => {
              await pedir('/autorizacion', { accion: 'revocada', ...(conCuenta ? {} : { correo }) });
              setRevocando(false);
              await recargar();
            });
          }}
        >
          <p className="text-sm leading-relaxed text-n-800">{tx.revocarAviso}</p>
          {!conCuenta && <CampoCorreo tx={tx} valor={correo} onCambio={setCorreo} />}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="danger" size="sm" loading={ocupado}>
              {tx.revocarConfirmar}
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => setRevocando(false)}>
              {tx.cancelar}
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {(a.estado !== 'otorgada' || a.pedir) && (
            <Button
              size="sm"
              loading={ocupado}
              onClick={() =>
                void ejecutar(async () => {
                  await autorizar('ajustes', a.versionVigente);
                  await recargar();
                })
              }
            >
              {tx.autorizar}
            </Button>
          )}
          {a.estado === 'otorgada' && (
            <Button variant="secondary" size="sm" onClick={() => setRevocando(true)}>
              {tx.revocar}
            </Button>
          )}
        </div>
      )}
      <Mensajes error={error} />
    </Tarjeta>
  );
}

function Descarga({ tx }: { tx: Textos }) {
  const { ocupado, error, ejecutar } = useAccion(tx);
  const [lista, setLista] = useState(false);

  async function descargar() {
    setLista(false);
    const res = await fetch('/api/privacidad/exportar', { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    const texto = unirExportacion(await res.text(), leerDatosNavegador(window.localStorage));
    const url = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download =
      res.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'mis-datos.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setLista(true);
  }

  return (
    <Tarjeta titulo={tx.expTitulo} desc={tx.expDesc}>
      <Button variant="secondary" size="sm" loading={ocupado} onClick={() => void ejecutar(descargar, tx.expError)}>
        {tx.expBoton}
      </Button>
      <Mensajes aviso={ocupado ? tx.expPreparando : lista ? tx.expLista : null} error={error} />
    </Tarjeta>
  );
}

function Solicitudes({ tx, fecha, datos, recargar }: Comun) {
  const id = useId();
  const [tipo, setTipo] = useState<'consulta' | 'reclamo'>('consulta');
  const [correo, setCorreo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const { ocupado, error, ejecutar } = useAccion(tx);

  return (
    <Tarjeta titulo={tx.solTitulo} desc={tx.solDesc}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setAviso(null);
          void ejecutar(async () => {
            const { solicitud: s } = await pedir<{ solicitud: SolicitudTitular }>('/solicitudes', {
              tipo,
              descripcion,
              ...(datos.conCuenta ? {} : { correo }),
            });
            setAviso(tx.solRadicada(s.radicado, fecha(s.venceEl)));
            setDescripcion('');
            await recargar();
          });
        }}
      >
        <fieldset>
          <legend className={ETIQUETA}>{tx.solTipo}</legend>
          <div className="flex gap-5">
            {(['consulta', 'reclamo'] as const).map((v) => (
              <label key={v} className="flex cursor-pointer items-center gap-2 text-sm text-n-800">
                <input
                  type="radio"
                  name={`${id}-tipo`}
                  value={v}
                  checked={tipo === v}
                  onChange={() => setTipo(v)}
                  className="h-4 w-4 accent-gold-600"
                />
                {tx[v]}
              </label>
            ))}
          </div>
        </fieldset>
        {!datos.conCuenta && <CampoCorreo tx={tx} valor={correo} onCambio={setCorreo} />}
        <div>
          <label htmlFor={`${id}-desc`} className={ETIQUETA}>
            {tx.solDescripcion}
          </label>
          <textarea
            id={`${id}-desc`}
            required
            minLength={10}
            maxLength={4000}
            rows={4}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            aria-describedby={`${id}-min`}
            className={CAMPO}
          />
          <p id={`${id}-min`} className="mt-1 text-xs text-n-700">
            {tx.solMinimo}
          </p>
        </div>
        <Button type="submit" size="sm" loading={ocupado}>
          {tx.solEnviar}
        </Button>
      </form>
      <Mensajes aviso={aviso} error={error} />

      {datos.solicitudes.length > 0 && (
        <>
          <h3 className="mt-6 text-sm font-semibold text-n-1000">{tx.solLista}</h3>
          <ul className="mt-2 divide-y divide-n-200 border-t border-n-200">
            {datos.solicitudes.map((s) => (
              <li key={s.id} className="py-3 text-sm">
                <p className="font-medium text-n-1000">
                  {tx[s.tipo as 'consulta']} {s.radicado}{' '}
                  <span className="font-normal text-n-700">{tx.estados[s.estado]}</span>
                </p>
                {s.estado !== 'respondida' && (
                  <p className="text-n-700">
                    {s.prorrogaHasta
                      ? tx.solProrroga(fecha(s.prorrogaHasta), s.prorrogaMotivo ?? '')
                      : tx.solVence(fecha(s.venceEl))}
                  </p>
                )}
                {s.respuesta && <p className="mt-1 whitespace-pre-line text-n-800">{s.respuesta}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </Tarjeta>
  );
}

function Conservado({ tx, fecha, vista }: { tx: Textos; fecha: Fecha; vista: Pick<VistaPreviaSupresion, 'seConserva' | 'conservarAlMenosHasta'> }) {
  if (vista.seConserva.length === 0) return null;
  // Agrupado por norma: repetir el motivo en cada renglón lo haría ilegible.
  const porMotivo = new Map<string, VistaPreviaSupresion['seConserva']>();
  for (const r of vista.seConserva) porMotivo.set(r.motivo, [...(porMotivo.get(r.motivo) ?? []), r]);
  return (
    <div>
      <h3 className="text-sm font-semibold text-n-1000">{tx.supSeConserva}</h3>
      {[...porMotivo].map(([motivo, filas]) => (
        <div key={motivo} className="mt-2">
          <p className="text-sm text-n-800">
            {filas.map((r) => `${r.dato} (${tx.registros(r.registros)})`).join(', ')}.
          </p>
          <p className="text-sm text-n-700">{motivo}</p>
        </div>
      ))}
      <p className="mt-2 text-sm text-n-800">
        {vista.conservarAlMenosHasta ? tx.supHasta(fecha(vista.conservarAlMenosHasta)) : tx.supSinFecha}
      </p>
    </div>
  );
}

function Supresion({ tx, fecha, datos, recargar }: Comun) {
  const id = useId();
  const [vista, setVista] = useState<VistaPreviaSupresion | null>(null);
  const [tramite, setTramite] = useState<{ solicitud: SolicitudTitular; ejecutable: boolean; frase: string } | null>(null);
  const [hecho, setHecho] = useState<SolicitudTitular | null>(null);
  const [correo, setCorreo] = useState('');
  const [entiende, setEntiende] = useState(false);
  const [cerrar, setCerrar] = useState(false);
  const [frase, setFrase] = useState('');
  const { ocupado, error, ejecutar } = useAccion(tx);

  const resultado = hecho?.resultado;
  if (resultado) {
    return (
      <Tarjeta titulo={tx.supTitulo}>
        <div role="status" className="space-y-4">
          <p className="text-sm font-medium text-n-1000">{tx.supHecho}</p>
          <Conservado
            tx={tx}
            fecha={fecha}
            vista={{ seConserva: resultado.retenido, conservarAlMenosHasta: resultado.conservarAlMenosHasta }}
          />
          <p className="text-sm text-n-700">{tx.supSinSincronizar}</p>
        </div>
        {resultado.cuentaCerrada && (
          <Button
            className="mt-4"
            size="sm"
            loading={ocupado}
            onClick={() =>
              void ejecutar(async () => {
                // La sesión ya no existe en el servidor; esto limpia las cookies.
                const { error: err } = await authClient.signOut();
                if (err) throw new Error('signout');
                // Recarga completa a propósito: descarta el estado de la sesión cerrada.
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                window.location.assign('/');
              }, tx.supErrorSalida)
            }
          >
            {tx.supSalir}
          </Button>
        )}
        <Mensajes error={error} />
      </Tarjeta>
    );
  }

  return (
    <Tarjeta titulo={tx.supTitulo} desc={tx.supDesc}>
      {!vista ? (
        <Button
          variant="secondary"
          size="sm"
          loading={ocupado}
          onClick={() => void ejecutar(async () => setVista(await pedir<VistaPreviaSupresion>('/supresion')))}
        >
          {tx.supRevisar}
        </Button>
      ) : (
        <div className="space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-n-1000">{tx.supSeSuprime}</h3>
            <p className="mt-2 text-sm text-n-800">
              {vista.seSuprime.length
                ? `${vista.seSuprime.map((r) => `${r.dato} (${tx.registros(r.registros)})`).join(', ')}.`
                : tx.supNada}
            </p>
          </div>
          <Conservado tx={tx} fecha={fecha} vista={vista} />

          {!tramite ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void ejecutar(async () => {
                  setTramite(await pedir('/supresion', datos.conCuenta ? {} : { correo }));
                  await recargar();
                });
              }}
            >
              {!datos.conCuenta && <CampoCorreo tx={tx} valor={correo} onCambio={setCorreo} />}
              <Button type="submit" variant="secondary" size="sm" loading={ocupado}>
                {tx.supSolicitar}
              </Button>
            </form>
          ) : (
            <>
              <p role="status" className="text-sm font-medium text-n-1000">
                {tx.supRadicada(tramite.solicitud.radicado)}
                {!tramite.ejecutable && ` ${tx.supPersona(fecha(tramite.solicitud.venceEl))}`}
              </p>
              {tramite.ejecutable && (
                <form
                  className="space-y-4 rounded-xl border border-danger/40 p-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void ejecutar(async () => {
                      const r = await pedir<{ solicitud: SolicitudTitular }>('/supresion/ejecutar', {
                        solicitudId: tramite.solicitud.id,
                        frase,
                        entiendeRetencion: true,
                        cerrarCuenta: cerrar,
                      });
                      limpiarNavegador(window.localStorage);
                      limpiarNavegador(window.sessionStorage);
                      setHecho(r.solicitud);
                    });
                  }}
                >
                  {(
                    [
                      ['entiende', tx.supEntiendo, entiende, setEntiende, true],
                      ['cerrar', tx.supCerrar, cerrar, setCerrar, false],
                    ] as const
                  ).map(([clave, texto, valor, cambiar, requerido]) => (
                    <div key={clave} className="flex items-start gap-2.5">
                      <input
                        id={`${id}-${clave}`}
                        type="checkbox"
                        required={requerido}
                        checked={valor}
                        onChange={(e) => cambiar(e.target.checked)}
                        className={`mt-0.5 h-4 w-4 shrink-0 accent-gold-600 ${FOCO}`}
                      />
                      <label htmlFor={`${id}-${clave}`} className="cursor-pointer text-sm leading-snug text-n-800">
                        {texto}
                      </label>
                    </div>
                  ))}
                  <div>
                    <label htmlFor={`${id}-frase`} className={ETIQUETA}>
                      {tx.supFrase(tramite.frase)}
                    </label>
                    <input
                      id={`${id}-frase`}
                      type="text"
                      autoComplete="off"
                      value={frase}
                      onChange={(e) => setFrase(e.target.value)}
                      className={`${CAMPO} max-w-sm`}
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="danger"
                    size="sm"
                    loading={ocupado}
                    disabled={!entiende || frase !== tramite.frase}
                  >
                    {ocupado ? tx.supEjecutando : tx.supEjecutar}
                  </Button>
                </form>
              )}
            </>
          )}
        </div>
      )}
      <Mensajes error={error} />
    </Tarjeta>
  );
}
