'use client';

import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { autorizar, ErrorPrivacidad, versionVigente } from '@/lib/privacy/cliente';
import type { CanalConsentimiento } from '@/lib/privacy/consentimiento';
import { CasillaAutorizacion } from './CasillaAutorizacion';

const TEXTOS = {
  es: {
    titulo: 'Sus datos personales',
    reintento: 'Necesitamos dejar constancia de la autorización que acaba de dar.',
    actualizada: 'Actualizamos la política de tratamiento de datos. Revísela y confirme si la autoriza.',
    pendiente: 'Aún no tenemos constancia de su autorización para tratar sus datos personales.',
    creada: 'Su cuenta quedó creada, pero no pudimos guardar su autorización. Inténtelo de nuevo.',
    cambio: 'La política cambió mientras la leía. Revísela y vuelva a marcar la casilla.',
    guardado: 'No pudimos guardar su autorización. Revise su conexión e inténtelo de nuevo.',
    guardando: 'Guardando…',
    reintentar: 'Reintentar',
    autorizar: 'Autorizar y continuar',
    ahoraNo: 'Ahora no',
  },
  en: {
    titulo: 'Your personal data',
    reintento: 'We need to record the authorisation you have just given.',
    actualizada: 'We updated the data processing policy. Review it and confirm whether you authorise it.',
    pendiente: 'We do not yet have a record of your authorisation to process your personal data.',
    creada: 'Your account was created, but we could not save your authorisation. Try again.',
    cambio: 'The policy changed while you were reading it. Review it and tick the box again.',
    guardado: 'We could not save your authorisation. Check your connection and try again.',
    guardando: 'Saving…',
    reintentar: 'Try again',
    autorizar: 'Authorise and continue',
    ahoraNo: 'Not now',
  },
} as const;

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
  const { language } = useLanguage();
  const t = TEXTOS[language];
  const esReintento = canal === 'registro';
  const [mostrada, setMostrada] = useState(version);
  const [marcada, setMarcada] = useState(esReintento);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<'creada' | 'cambio' | 'guardado' | null>(esReintento ? 'creada' : null);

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
        setError('cambio');
      } else {
        setError('guardado');
      }
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-5">
      <div>
        <h1 ref={titulo} tabIndex={-1} className="font-heading text-4xl leading-tight text-n-1000 focus:outline-none">
          {t.titulo}
        </h1>
        <p className="mt-3 text-md leading-normal text-n-700">
          {esReintento ? t.reintento : actualizada ? t.actualizada : t.pendiente}
        </p>
      </div>
      <CasillaAutorizacion id="paso-autorizacion" marcada={marcada} onCambio={setMarcada} idioma={language} />
      <div role="alert" className="text-sm font-medium text-danger empty:-mt-5">
        {error && t[error]}
      </div>
      <div className="flex flex-col gap-2">
        <Button type="submit" size="lg" loading={guardando} disabled={!marcada} className="w-full">
          {guardando ? t.guardando : esReintento ? t.reintentar : t.autorizar}
        </Button>
        {onOmitir && (
          <Button variant="ghost" size="lg" onClick={onOmitir} className="w-full" type="button">
            {t.ahoraNo}
          </Button>
        )}
      </div>
    </form>
  );
}
