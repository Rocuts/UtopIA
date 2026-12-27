'use client';

/** Cuánto se le debe a una persona cuando se va, concepto por concepto. */
import { useState } from 'react';
import { CAMPO } from '@/components/workspace/pyme/ui';
import { valorParaLiquidar } from '@/lib/normativa/parametros-anuales';
import {
  liquidacionContrato,
  type CausaTerminacion,
  type ConceptoLiquidacion,
} from '../data/calc';
import { Campo, CampoNumero, Cuadro, Fila, Formulario, Pantalla } from '../design/primitives';
import { CampoFecha, NotasCalculo, periodoInicial } from './Periodo';

const CAUSAS: Record<CausaTerminacion, string> = {
  renuncia: 'Renunció',
  despido_sin_justa_causa: 'Despido sin justa causa',
  mutuo_acuerdo: 'Mutuo acuerdo',
  justa_causa: 'Despido con justa causa',
};

const CONCEPTOS: Record<ConceptoLiquidacion, string> = {
  cesantias: 'Cesantías',
  intereses_cesantias: 'Intereses de cesantías',
  prima: 'Prima proporcional',
  vacaciones: 'Vacaciones',
  indemnizacion: 'Indemnización por despido',
};

export function LiquidarContrato() {
  const [fechaRetiro, setFechaRetiro] = useState<string>(periodoInicial);
  const [fechaIngreso, setFechaIngreso] = useState<string>(() => `${periodoInicial().slice(0, 4)}-01-01`);
  const [salarioEscrito, setSalario] = useState<number | null>(null);
  const [salarioAnteriorEscrito, setSalarioAnterior] = useState<number | null>(null);
  const [vacacionesTomadas, setVacacionesTomadas] = useState<number>(0);
  const [causa, setCausa] = useState<CausaTerminacion>('renuncia');

  // Sin sueldo escrito, el mínimo de cada año. Un año sin norma empieza en 0.
  const anioRetiro = Number(fechaRetiro.slice(0, 4));
  const minimo = (anio: number) => valorParaLiquidar('SMMLV', anio) ?? 0;
  const salario = salarioEscrito ?? minimo(anioRetiro);
  const cruzaAnio = fechaIngreso < `${anioRetiro}-01-01`;
  const salarioAnterior = salarioAnteriorEscrito ?? salarioEscrito ?? minimo(anioRetiro - 1);

  const r = liquidacionContrato({
    fechaIngreso,
    fechaRetiro,
    salarios: cruzaAnio
      ? [
          { desde: fechaIngreso, salario: salarioAnterior },
          { desde: `${anioRetiro}-01-01`, salario },
        ]
      : [{ desde: fechaIngreso, salario }],
    causa,
    diasVacacionesDisfrutados: vacacionesTomadas,
  });

  return (
    <Pantalla titulo="Liquidar a una persona" bajada="Lo que se le debe cuando se va.">
      <Formulario>
        <CampoFecha
          label="Día en que entró"
          fecha={fechaIngreso}
          max={fechaRetiro}
          onChange={(f) => f <= fechaRetiro && setFechaIngreso(f)}
        />
        <CampoFecha
          label="Último día de trabajo"
          fecha={fechaRetiro}
          onChange={(f) => f >= fechaIngreso && setFechaRetiro(f)}
        />
        <CampoNumero rotulo={cruzaAnio ? `Sueldo en ${anioRetiro}` : 'Sueldo'} valor={salario} onChange={setSalario} />
        {cruzaAnio && (
          <CampoNumero
            rotulo={`Sueldo hasta diciembre de ${anioRetiro - 1}`}
            ayuda={`Las cesantías de ${anioRetiro - 1} se liquidan con el sueldo de ese año.`}
            valor={salarioAnterior}
            onChange={setSalarioAnterior}
          />
        )}
        <CampoNumero
          rotulo="Días hábiles de vacaciones que ya tomó"
          valor={vacacionesTomadas}
          onChange={setVacacionesTomadas}
        />
        <Campo rotulo="Por qué se va">
          {(id) => (
            <select
              id={id}
              value={causa}
              onChange={(e) => setCausa(e.target.value as CausaTerminacion)}
              className={CAMPO}
            >
              {Object.entries(CAUSAS).map(([valor, texto]) => (
                <option key={valor} value={valor}>{texto}</option>
              ))}
            </select>
          )}
        </Campo>
      </Formulario>

      <Cuadro titulo="Lo que se le debe" bajada={`${r.diasTotales} días en total, contando meses de 30 días.`}>
        {r.lineas.map((l) => (
          <Fila
            key={`${l.concepto}-${l.desde}`}
            rotulo={
              l.concepto === 'cesantias' || l.concepto === 'intereses_cesantias'
                ? `${CONCEPTOS[l.concepto]} ${l.anio}`
                : CONCEPTOS[l.concepto]
            }
            nota={`${l.dias} días. ${l.norma}`}
            valor={l.valor}
          />
        ))}
        <Fila rotulo="Total a pagar" valor={r.total} total />
      </Cuadro>
      {causa !== 'despido_sin_justa_causa' && (
        <p className="text-md text-n-700">No lleva indemnización: sólo se paga en el despido sin justa causa.</p>
      )}
      <NotasCalculo notas={r.notas} />
    </Pantalla>
  );
}
