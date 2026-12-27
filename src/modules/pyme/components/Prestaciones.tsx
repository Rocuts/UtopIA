'use client';

/** Cuánto guardar al mes para prima, cesantías, intereses y vacaciones. */
import { useState } from 'react';
import { plazosCesantias, smmlvEn } from '@/lib/payroll/normativa-laboral';
import { auxTransporteAplicable, provisionesMensuales } from '../data/calc';
import { CampoNumero, Cuadro, Fila, Formulario, Pantalla } from '../design/primitives';
import { SelectorPeriodo, periodoInicial } from './Periodo';

const dia = (iso: string) => `${Number(iso.slice(8))} de ${iso.slice(5, 7) === '01' ? 'enero' : 'febrero'}`;
const plazo = (p: { limite: string; recomendado: string }) =>
  p.limite === p.recomendado
    ? dia(p.limite)
    : `${dia(p.limite)} (no es día hábil: hágalo el ${dia(p.recomendado)})`;

export function Prestaciones() {
  const [fecha, setFecha] = useState<string>(periodoInicial);
  // Sin sueldo escrito, el mínimo del año del periodo.
  const [salarioEscrito, setSalario] = useState<number | null>(null);
  const salario = salarioEscrito ?? smmlvEn(fecha);
  const prov = provisionesMensuales(salario, auxTransporteAplicable(salario, fecha));
  const anio = Number(fecha.slice(0, 4));
  const plazos = plazosCesantias(anio);

  return (
    <Pantalla
      titulo="Lo que debe ir guardando"
      bajada="Prima, cesantías y vacaciones de una persona. Guárdelo aparte de la caja del negocio."
    >
      <Formulario>
        <SelectorPeriodo fecha={fecha} onChange={setFecha} />
        <CampoNumero rotulo="Sueldo del mes" valor={salario} onChange={setSalario} />
      </Formulario>
      <Cuadro titulo="Cada mes">
        <Fila rotulo="Prima" nota="15 días de sueldo por semestre (CST art. 306 a 308)" valor={prov.prima} />
        <Fila rotulo="Cesantías" nota="Un mes de sueldo por año (Ley 50/1990)" valor={prov.cesantias} />
        <Fila
          rotulo="Intereses a las cesantías"
          nota="12 % al año sobre las cesantías (Ley 52/1975)"
          valor={prov.intereses}
        />
        <Fila
          rotulo="Vacaciones"
          nota="15 días hábiles por año, sólo sobre el salario (CST art. 186)"
          valor={prov.vacaciones}
        />
        <Fila rotulo="Total para guardar" valor={prov.total} total />
      </Cuadro>
      <section>
        <h2 className="font-heading text-xl text-n-1000">Cuándo se paga</h2>
        <p className="mt-1 text-md leading-normal text-n-700">
          La prima, a más tardar el 30 de junio y el 20 de diciembre. De lo causado en {anio}, los intereses de
          cesantías se pagan hasta el {plazo(plazos.intereses)} de {anio + 1} y las cesantías se consignan hasta el{' '}
          {plazo(plazos.consignacion)}.
        </p>
      </section>
    </Pantalla>
  );
}
