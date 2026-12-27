'use client';

import { useEffect, useRef, useState } from 'react';

import { autorizar, ErrorPrivacidad, versionVigente } from '@/lib/privacy/cliente';
import type { CanalConsentimiento } from '@/lib/privacy/consentimiento';
import { CasillaAutorizacion } from './CasillaAutorizacion';
import { FOCO } from './estilos';

/**
 * Paso posterior al ingreso o al registro.
 *
 * - `registro`: la cuenta ya existe, pero la autorización que el titular marcó
 *   no quedó guardada. Se conserva la marca y sólo se reintenta el guardado.
 * - `ingreso`: usuario existente sin autorización, o con una de otra versión de
 *   la política. Puede aplazarla; nunca aparece premarcada.
 */
export function PasoAutorizacion({
  canal,
  version,
  actualizada = false,
  onListo,
  onOmitir,
}: {
  canal: Extract<CanalConsentimiento, 'registro' | 'ingreso'>;
  /** Versión que se le mostró; null si no se pudo consultar. */
  version: string | null;
  /** true si ya había autorizado una versión anterior. */
  actualizada?: boolean;
  onListo: () => void;
  onOmitir?: () => void;
}) {
  const esReintento = canal === 'registro';
  const [mostrada, setMostrada] = useState(version);
  const [marcada, setMarcada] = useState(esReintento);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(
    esReintento ? 'Su cuenta quedó creada, pero no pudimos guardar su autorización. Inténtelo de nuevo.' : null,
  );

  // El paso reemplaza al formulario: sin mover el foco, quien usa lector de
  // pantalla no sabe que la vista cambió.
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => titulo.current?.focus(), []);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      const v = mostrada ?? (await versionVigente());
      setMostrada(v);
      await autorizar(canal, v);
      onListo();
    } catch (err) {
      if (err instanceof ErrorPrivacidad && err.codigo === 'version_desactualizada') {
        // Cambió el texto: lo que marcó ya no corresponde a lo que se guardaría.
        setMostrada(String(err.cuerpo.versionVigente));
        setMarcada(false);
        setError('La política cambió mientras la leía. Revísela y vuelva a marcar la casilla.');
      } else {
        setError('No pudimos guardar su autorización. Revise su conexión e inténtelo de nuevo.');
      }
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-5">
      <div>
        <h1
          ref={titulo}
          tabIndex={-1}
          style={{ fontFamily: 'var(--font-serif-elite, serif)', fontWeight: 500, letterSpacing: '-0.02em' }}
          className="text-3xl text-n-1000 focus:outline-none"
        >
          Sus datos personales
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-n-700">
          {esReintento
            ? 'Necesitamos dejar constancia de la autorización que acaba de dar.'
            : actualizada
              ? 'Actualizamos la política de tratamiento de datos. Revísela y confirme si la autoriza.'
              : 'Aún no tenemos constancia de su autorización para tratar sus datos personales.'}
        </p>
      </div>
      <CasillaAutorizacion id="paso-autorizacion" marcada={marcada} onCambio={setMarcada} />
      <div role="alert" className="text-sm text-danger">
        {error}
      </div>
      <div className="flex flex-col gap-2">
        <button
          type="submit"
          disabled={guardando || !marcada}
          className={`h-12 w-full rounded-xl bg-n-1000 text-sm font-semibold text-n-0 transition-colors hover:bg-n-800 disabled:cursor-not-allowed disabled:bg-n-200 disabled:text-n-700 ${FOCO}`}
        >
          {guardando ? 'Guardando…' : esReintento ? 'Reintentar' : 'Autorizar y continuar'}
        </button>
        {onOmitir && (
          <button
            type="button"
            onClick={onOmitir}
            className={`h-11 w-full rounded-xl text-sm font-medium text-n-700 transition-colors hover:text-n-1000 ${FOCO}`}
          >
            Ahora no
          </button>
        )}
      </div>
    </form>
  );
}
