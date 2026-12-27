'use client';

/**
 * Cifras legales del año elegido, lo que costaría el equipo ese año y los
 * cambios que vienen. Todo sale de los parámetros normativos por año; una cifra
 * sin norma expedida no se ofrece.
 */
import { useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { aniosTabulados } from '@/lib/normativa/parametros-anuales';
import { anioDe, cambiosLaboralesProximos } from '@/lib/payroll/normativa-laboral';
import {
  cifrasDelAnio,
  costoEquipoEnAnio,
  textosNorma,
  type PersonaParaProyectar,
} from '@/components/workspace/pyme/empleados-norma';
import { Opciones, cop, fechaCivil, mayuscula } from '@/components/workspace/pyme/ui';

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
  const filas: [rotulo: string, valor: number, ...notas: string[]][] = [
    [tx.smmlv, c.smmlv, c.normaSmmlv],
    [tx.auxilio, c.auxilio, tx.auxilioAyuda.replace('{tope}', cop(c.topeAuxilio)), c.normaAuxilio],
    [tx.tope114, c.topeExoneracion, `${c.smmlvExoneracion} SMMLV`, c.normaExoneracion],
    [tx.integral, c.integralMinimo, '13 SMMLV, CST art. 132'],
  ];

  return (
    <section aria-labelledby="cifras-ano">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="cifras-ano" className="font-heading text-xl text-n-1000">{tx.titulo}</h2>
        <Opciones
          etiqueta={tx.elegirAnio}
          valor={anio}
          onChange={setElegido}
          opciones={anios.map((a) => ({ valor: a, texto: String(a) }))}
        />
      </div>
      <table className="tabla mt-3">
        <tbody className="text-md">
          {filas.map(([rotulo, valor, ...notas]) => (
            <tr key={rotulo}>
              <th scope="row">
                {rotulo}
                {notas.filter(Boolean).map((n) => (
                  <span key={n} className="mt-0.5 block text-sm text-n-700">{mayuscula(n)}</span>
                ))}
              </th>
              <td className="cifra font-semibold text-n-1000">{cop(valor, language)}</td>
            </tr>
          ))}
          {costo !== null && (
            <tr className="total">
              <th scope="row">
                {tx.equipo}
                <span className="mt-0.5 block text-sm font-normal text-n-700">{tx.equipoAyuda}</span>
              </th>
              <td className="cifra">{cop(costo, language)}</td>
            </tr>
          )}
        </tbody>
      </table>

      {proximos.length > 0 && (
        <>
          <h3 className="mt-7 font-heading text-lg text-n-1000">{tx.proximos}</h3>
          <table className="tabla mt-1">
            <tbody className="text-md">
              {proximos.map((p) => (
                <tr key={p.desde}>
                  <td className="w-28 whitespace-nowrap text-n-700">
                    <time dateTime={p.desde}>
                      {fechaCivil(p.desde, language, { day: 'numeric', month: 'short', year: 'numeric' })}
                    </time>
                  </td>
                  <td>{p[language]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
