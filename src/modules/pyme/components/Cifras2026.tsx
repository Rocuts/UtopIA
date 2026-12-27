'use client';

/**
 * Cifras legales del mes elegido (el nombre del archivo es histórico): sueldo,
 * aportes, horas extra y topes. Todo sale de `normativaVigente` y de calc.
 */
import { useState } from 'react';
import { TRAMOS_SALUD_DEPENDIENTE_2027 } from '@/lib/payroll/normativa-laboral';
import { normativaVigente } from '../data/normativa2026';
import { formatCOP, formatRate, recargosHora, recargosVigentes } from '../data/calc';
import { Cuadro, Fila, Formulario, Pantalla } from '../design/primitives';
import { CambiosProximos, SelectorPeriodo, nombrePeriodo, periodoInicial } from './Periodo';

export function Cifras2026() {
  const [fecha, setFecha] = useState<string>(periodoInicial);
  const N = normativaVigente(fecha);
  const hora = recargosHora(fecha);
  const r = recargosVigentes(fecha);
  const { EXONERACION: ex, PILA } = N;
  const saludPorTramos = ex.marginal !== null; // mismo cambio: Ley 2646 de 2026
  const saludMax = TRAMOS_SALUD_DEPENDIENTE_2027[TRAMOS_SALUD_DEPENDIENTE_2027.length - 1].tarifa;
  const reparto = (t: { empleador: number; empleado: number }) =>
    `${formatRate(t.empleador)} usted, ${formatRate(t.empleado)} la persona`;

  return (
    <Pantalla titulo={`Las cifras del ${N.ANIO}`} bajada={`Vigentes en ${nombrePeriodo(fecha)}.`}>
      <Formulario>
        <SelectorPeriodo fecha={fecha} onChange={setFecha} />
      </Formulario>
      <CambiosProximos fecha={fecha} />

      <Cuadro titulo="El sueldo">
        <Fila rotulo="Salario mínimo" nota={N.NORMAS.SMMLV} valor={N.SMMLV} />
        <Fila
          rotulo="Auxilio de transporte"
          nota={`Si gana hasta 2 mínimos. ${N.NORMAS.AUX_TRANSPORTE}`}
          valor={N.AUX_TRANSPORTE}
        />
        <Fila rotulo="Mínimo con auxilio" valor={N.TOTAL_MINIMO} />
        <Fila rotulo="Jornada de la semana" nota="Ley 2101/2021" valor={`${N.JORNADA_SEMANAL} horas`} />
        <Fila
          rotulo="Una hora normal"
          nota={`El mínimo dividido entre ${N.HORAS_MES} horas al mes`}
          valor={N.HORA_ORDINARIA}
        />
      </Cuadro>

      <Cuadro titulo="Los aportes de cada mes" bajada="Se pagan juntos en la planilla PILA.">
        <Fila
          rotulo="Salud"
          nota={
            saludPorTramos
              ? `La persona aporta ${formatRate(PILA.salud.empleado)} hasta 3 mínimos y hasta ${formatRate(saludMax)} si gana más (Ley 2646/2026)`
              : 'Ley 100/1993, art. 204'
          }
          valor={reparto(PILA.salud)}
        />
        <Fila rotulo="Pensión" nota="Ley 100/1993, art. 20" valor={reparto(PILA.pension)} />
        <Fila
          rotulo="ARL, riesgo I"
          nota="Decreto 1772/1994"
          valor={`${formatRate(PILA.arlClaseI.empleador)} usted`}
        />
        <Fila rotulo="Caja de compensación" nota="Ley 21/1982" valor={`${formatRate(PILA.ccf.empleador)} usted`} />
        <Fila
          rotulo="SENA e ICBF"
          nota={
            ex.marginal
              ? `Sin salud, SENA ni ICBF hasta ${ex.umbralSmmlv} mínimos; por encima, ${formatRate(ex.marginal.salud + ex.marginal.icbf + ex.marginal.sena)} sólo sobre el exceso (${ex.norma})`
              : `Sin salud, SENA ni ICBF si gana menos de ${ex.umbralSmmlv} mínimos (${ex.norma})`
          }
          valor={`${formatRate(PILA.sena.empleador)} y ${formatRate(PILA.icbf.empleador)} usted`}
        />
      </Cuadro>

      <Cuadro titulo="Horas extra y recargos" bajada="Lo que vale cada hora con el salario mínimo.">
        <Fila rotulo="Extra de día" nota={`${formatRate(r.heDiurna)} más (CST art. 168)`} valor={hora.extraDiurna} />
        <Fila rotulo="Extra de noche" nota={`${formatRate(r.heNocturna)} más`} valor={hora.extraNocturna} />
        <Fila
          rotulo="Normal de noche"
          nota={`${formatRate(r.recargoNocturno)} más desde las 7 p. m.; no es extra`}
          valor={hora.nocturna}
        />
        <Fila
          rotulo="Domingo o festivo de día"
          nota={`${formatRate(r.dominicalDiurno)} más (Ley 2466/2025)`}
          valor={hora.dominicalDiurna}
        />
        <Fila
          rotulo="Extra de noche en domingo"
          nota={`${formatRate(r.heDominicalNocturna)} más`}
          valor={hora.extraDominicalNocturna}
        />
      </Cuadro>

      <Cuadro titulo="Topes">
        <Fila rotulo="Para dar auxilio de transporte" nota="2 SMMLV" valor={N.LIM_AUX_TRANSPORTE} />
        <Fila
          rotulo="Para no pagar salud, SENA ni ICBF"
          nota={`${ex.umbralSmmlv} SMMLV (${ex.norma})`}
          valor={N.LIM_EXENTO_PARAFISCAL}
        />
        <Fila
          rotulo="UVT, para impuestos"
          nota={
            N.UVT === null
              ? `Sin resolución expedida${N.UVT_PROYECTO ? `; el proyecto de la DIAN propone ${formatCOP(N.UVT_PROYECTO)}` : ''}`
              : N.NORMAS.UVT
          }
          valor={N.UVT}
        />
      </Cuadro>
    </Pantalla>
  );
}
