'use client';

/**
 * Cuánto cuesta una persona al mes, con el sueldo que se escriba; sin escribir
 * nada, el salario mínimo del año del periodo.
 */
import { useState } from 'react';
import { smmlvEn } from '@/lib/payroll/normativa-laboral';
import {
  auxTransporteAplicable,
  formatCOP,
  netoEmpleado,
  pilaEmpleador,
  provisionesMensuales,
} from '../data/calc';
import { CampoNumero, Cuadro, Fila, Formulario, Pantalla } from '../design/primitives';
import { SelectorPeriodo, periodoInicial } from './Periodo';

export function MiEquipoNomina() {
  const [fecha, setFecha] = useState<string>(periodoInicial);
  const [salarioEscrito, setSalario] = useState<number | null>(null);
  const salario = salarioEscrito ?? smmlvEn(fecha);

  const aux = auxTransporteAplicable(salario, fecha);
  const pilaPatron = Math.round(pilaEmpleador(salario, 30, { fecha }).total);
  const provisiones = provisionesMensuales(salario, aux).total;
  const neto = Math.round(netoEmpleado(salario + aux, salario, 30, 0, fecha));

  return (
    <Pantalla titulo="Cuánto cuesta una persona" bajada="Escriba el sueldo y vea lo que recibe y lo que usted paga.">
      <Formulario>
        <SelectorPeriodo fecha={fecha} onChange={setFecha} />
        <CampoNumero
          rotulo="Sueldo del mes"
          ayuda={salarioEscrito === null ? 'Es el salario mínimo; cámbielo si paga otro.' : undefined}
          valor={salario}
          onChange={setSalario}
        />
      </Formulario>
      <Cuadro titulo="Lo que usted paga al mes">
        <Fila rotulo="Sueldo" valor={salario} />
        <Fila rotulo="Auxilio de transporte" valor={aux} />
        <Fila rotulo="Aportes a su cargo" nota="Van en la PILA (Ley 100/1993)" valor={pilaPatron} />
        <Fila rotulo="Para guardar" nota="Prima, cesantías, intereses y vacaciones" valor={provisiones} />
        {/* Suma de partes redondeadas: con el mínimo da COSTO_REAL_EMPLEADO_MES del año. */}
        <Fila rotulo="Le cuesta al mes" valor={salario + aux + pilaPatron + provisiones} total />
      </Cuadro>
      <p className="text-lg text-n-1000">La persona recibe {formatCOP(neto)} al mes.</p>
    </Pantalla>
  );
}
