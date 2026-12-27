'use client';

/**
 * CifrasLaboralesPanel — cifras legales del año elegido, lo que costaría el
 * equipo ese año y los cambios que vienen. Todo sale de los parámetros
 * normativos por año; una cifra sin norma expedida no se ofrece.
 */
import { useState } from 'react';

import { cn } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';
import { formatPesosInteger } from '@/lib/format/cop';
import { aniosTabulados } from '@/lib/normativa/parametros-anuales';
import { anioDe, cambiosLaboralesProximos } from '@/lib/payroll/normativa-laboral';
import {
  cifrasDelAnio,
  costoEquipoEnAnio,
  textosNorma,
  type PersonaParaProyectar,
} from '@/components/workspace/pyme/empleados-norma';

const cop = (n: number) => `$${formatPesosInteger(Math.round(n))}`;

function Cifra({ label, value, nota }: { label: string; value: string; nota: string }) {
  return (
    <div className="rounded-md border border-n-200 bg-n-50 px-3.5 py-3">
      <dt className="text-xs font-semibold text-n-700">{label}</dt>
      <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-n-1000">{value}</dd>
      <dd className="mt-0.5 text-xs text-n-600">{nota}</dd>
    </div>
  );
}

export function CifrasLaboralesPanel({
  personas,
  empleador114_1,
}: {
  personas: PersonaParaProyectar[];
  empleador114_1: boolean | null;
}) {
  const { language } = useLanguage();
  const tx = textosNorma(language);
  const anios = aniosTabulados('SMMLV').filter((a) => cifrasDelAnio(a) !== null);
  const actual = anioDe();
  const [elegido, setElegido] = useState<number | null>(null);
  const anio = elegido ?? (anios.includes(actual) ? actual : anios[anios.length - 1]);
  const c = cifrasDelAnio(anio);
  if (!c) return null;

  const costo = costoEquipoEnAnio(personas, anio, empleador114_1);
  const proximos = cambiosLaboralesProximos();

  return (
    <section className="mb-6 rounded-xl border border-n-200 bg-n-0 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-bold text-n-1000">{tx.titulo}</h2>
        <div role="group" aria-label={tx.elegirAnio} className="flex gap-1.5">
          {anios.map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={a === anio}
              onClick={() => setElegido(a)}
              className={cn(
                'h-9 rounded-md border px-3.5 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-area-pyme',
                a === anio
                  ? 'border-area-pyme bg-area-pyme/15 text-n-1000'
                  : 'border-n-200 text-n-700 hover:text-n-1000',
              )}
            >
              {a}
            </button>
          ))}
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-1 gap-2.5 min-[460px]:grid-cols-2">
        <Cifra label={tx.smmlv} value={cop(c.smmlv)} nota={c.normaSmmlv} />
        <Cifra
          label={tx.auxilio}
          value={cop(c.auxilio)}
          nota={`${tx.auxilioAyuda.replace('{tope}', cop(c.topeAuxilio))} · ${c.normaAuxilio}`}
        />
        <Cifra
          label={tx.tope114}
          value={cop(c.topeExoneracion)}
          nota={`${c.smmlvExoneracion} SMMLV · ${c.normaExoneracion}`}
        />
        <Cifra label={tx.integral} value={cop(c.integralMinimo)} nota="13 SMMLV · CST art. 132" />
      </dl>

      {costo !== null && (
        <p className="mt-3 text-sm text-n-700">
          {tx.equipo}{' '}
          <span className="font-mono font-semibold tabular-nums text-n-1000">{cop(costo)}</span>
          <span className="mt-0.5 block text-xs text-n-600">{tx.equipoAyuda}</span>
        </p>
      )}

      {proximos.length > 0 && (
        <>
          <h3 className="mt-4 text-sm font-semibold text-n-1000">{tx.proximos}</h3>
          <ul className="mt-1.5 space-y-1.5 text-sm text-n-700">
            {proximos.map((p) => (
              <li key={p.desde}>
                <time dateTime={p.desde} className="font-semibold tabular-nums text-n-1000">
                  {new Date(`${p.desde}T12:00:00Z`).toLocaleDateString(
                    language === 'en' ? 'en-US' : 'es-CO',
                    { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' },
                  )}
                </time>
                {': '}
                {p[language]}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
