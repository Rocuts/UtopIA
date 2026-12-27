'use client';

import Link from 'next/link';

import { useLanguage } from '@/context/LanguageContext';
import {
  ENCARGADOS,
  FINALIDADES,
  POLITICA_VIGENTE_DESDE,
  seccionesPolitica,
  type Idioma,
} from '@/lib/privacy/politica';
import { responsableCompleto, type ResponsableTratamiento } from '@/lib/privacy/responsable';
import { ENLACE, FOCO } from './estilos';

const TEXTOS = {
  es: {
    titulo: 'Política de tratamiento de datos personales',
    vigencia: (f: string, v: string) => `Vigente desde el ${f}. Versión ${v}.`,
    cambiarIdioma: 'Read in English',
    contenido: 'Contenido',
    responsable: 'Quién responde por sus datos',
    pendiente: 'Pendiente de configurar',
    incompleto:
      'Faltan datos del responsable. Mientras se completan, esta política es provisional y le pediremos de nuevo la autorización cuando cambie.',
    campos: {
      razonSocial: 'Responsable',
      nit: 'NIT',
      domicilio: 'Domicilio',
      direccion: 'Dirección',
      correo: 'Correo',
      telefono: 'Teléfono',
      area: 'Atención de consultas y reclamos',
    },
    finalidades: 'Para qué usamos sus datos',
    encargados: 'Proveedores que tratan datos por cuenta nuestra',
    encargadosIntro:
      'Los marcados «según uso» sólo reciben datos si la función está activa o usted la utiliza.',
    proveedor: 'Proveedor',
    pais: 'País',
    uso: 'Qué hace y qué recibe',
    segunUso: 'según uso',
    otros:
      'Si conecta un ERP (Siigo, Alegra u otro), consultamos sus datos allí con las credenciales que usted entrega. Los informes en HTML cargan tipografías de Google, que recibe la dirección IP de quien los abre.',
    ejercer: 'Ir a Privacidad y datos',
  },
  en: {
    titulo: 'Personal data processing policy',
    vigencia: (f: string, v: string) => `In force since ${f}. Version ${v}.`,
    cambiarIdioma: 'Leer en español',
    contenido: 'Contents',
    responsable: 'Who is accountable for your data',
    pendiente: 'Not configured yet',
    incompleto:
      'Some controller details are missing. Until they are completed this policy is provisional, and we will ask for your authorisation again when it changes.',
    campos: {
      razonSocial: 'Controller',
      nit: 'NIT (tax ID)',
      domicilio: 'Domicile',
      direccion: 'Address',
      correo: 'Email',
      telefono: 'Phone',
      area: 'Queries and claims handled by',
    },
    finalidades: 'What we use your data for',
    encargados: 'Providers that process data on our behalf',
    encargadosIntro:
      'Those marked “when used” only receive data if the feature is active or you use it.',
    proveedor: 'Provider',
    pais: 'Country',
    uso: 'What it does and receives',
    segunUso: 'when used',
    otros:
      'If you connect an ERP (Siigo, Alegra or another), we query your data there with the credentials you provide. HTML reports load Google fonts, so Google receives the IP address of whoever opens them.',
    ejercer: 'Go to Privacy and data',
  },
} as const;

const H2 = 'font-serif-elite text-2xl font-medium text-n-1000 scroll-mt-28';
const P = 'mt-3 leading-relaxed text-n-800';

export function PoliticaPrivacidad({
  responsable,
  version,
}: {
  responsable: ResponsableTratamiento;
  version: string;
}) {
  const { language, setLanguage } = useLanguage();
  const idioma: Idioma = language;
  const tx = TEXTOS[idioma];
  const secciones = seccionesPolitica(idioma);
  const vigencia = new Date(`${POLITICA_VIGENTE_DESDE}T12:00:00-05:00`).toLocaleDateString(
    idioma === 'es' ? 'es-CO' : 'en-US',
    { timeZone: 'America/Bogota', day: 'numeric', month: 'long', year: 'numeric' },
  );
  const indice = [
    { id: 'responsable', titulo: tx.responsable },
    { id: 'finalidades', titulo: tx.finalidades },
    { id: 'encargados', titulo: tx.encargados },
    ...secciones.map(({ id, titulo }) => ({ id, titulo })),
  ];

  return (
    <main lang={idioma} className="min-h-screen bg-n-0 px-6 pb-20 pt-32">
      <div className="mx-auto max-w-[72ch]">
        <h1 className="font-serif-elite text-4xl font-medium leading-tight tracking-tight text-n-1000">
          {tx.titulo}
        </h1>
        <p className="mt-3 text-sm text-n-700">{tx.vigencia(vigencia, version)}</p>
        <button
          type="button"
          lang={idioma === 'es' ? 'en' : 'es'}
          onClick={() => setLanguage(idioma === 'es' ? 'en' : 'es')}
          className={`mt-2 text-sm ${ENLACE}`}
        >
          {tx.cambiarIdioma}
        </button>

        <nav aria-label={tx.contenido} className="mt-8 border-y border-n-200 py-5">
          <ol className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
            {indice.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className={`text-n-800 hover:text-n-1000 hover:underline ${FOCO}`}>
                  {s.titulo}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <section className="mt-10">
          <h2 id="responsable" className={H2}>
            {tx.responsable}
          </h2>
          {!responsableCompleto(responsable) && (
            <p className="mt-3 rounded-lg border border-n-300 bg-n-50 px-4 py-3 text-sm text-n-800">
              {tx.incompleto}
            </p>
          )}
          <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
            {(Object.keys(tx.campos) as Array<keyof ResponsableTratamiento>).map((campo) => (
              <div key={campo} className="contents">
                <dt className="font-medium text-n-1000">{tx.campos[campo]}</dt>
                <dd className="mb-2 text-n-800 sm:mb-0">
                  {responsable[campo] === null ? (
                    <span className="italic text-n-700">{tx.pendiente}</span>
                  ) : campo === 'correo' ? (
                    <a href={`mailto:${responsable.correo}`} className={ENLACE}>
                      {responsable.correo}
                    </a>
                  ) : (
                    responsable[campo]
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-10">
          <h2 id="finalidades" className={H2}>
            {tx.finalidades}
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-n-800">
            {FINALIDADES.map((f) => (
              <li key={f.id}>{f[idioma]}</li>
            ))}
          </ul>
        </section>

        <section className="mt-10">
          <h2 id="encargados" className={H2}>
            {tx.encargados}
          </h2>
          <p className={P}>{tx.encargadosIntro}</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-n-300 text-n-1000">
                  <th scope="col" className="py-2 pr-4 font-semibold">{tx.proveedor}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{tx.pais}</th>
                  <th scope="col" className="py-2 font-semibold">{tx.uso}</th>
                </tr>
              </thead>
              <tbody>
                {ENCARGADOS.map((e) => (
                  <tr key={e.nombre} className="border-b border-n-200 align-top text-n-800">
                    <th scope="row" className="py-3 pr-4 font-medium text-n-1000">
                      {e.nombre}
                      {!e.siempre && <span className="block text-xs font-normal text-n-700">{tx.segunUso}</span>}
                    </th>
                    <td className="py-3 pr-4">{e.pais[idioma]}</td>
                    <td className="py-3">{e.uso[idioma]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={P}>{tx.otros}</p>
        </section>

        {secciones.map((s) => (
          <section key={s.id} className="mt-10">
            <h2 id={s.id} className={H2}>
              {s.titulo}
            </h2>
            {s.lista ? (
              <>
                <p className={P}>{s.parrafos[0]}</p>
                <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-n-800">
                  {s.lista.map((punto) => (
                    <li key={punto}>{punto}</li>
                  ))}
                </ul>
              </>
            ) : (
              s.parrafos.map((p) => (
                <p key={p} className={P}>
                  {p}
                </p>
              ))
            )}
            {s.id === 'procedimiento' && (
              <Link href="/workspace/settings" className={`mt-3 inline-block ${ENLACE}`}>
                {tx.ejercer}
              </Link>
            )}
          </section>
        ))}
      </div>
    </main>
  );
}
