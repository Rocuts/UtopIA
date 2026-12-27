'use client';

/**
 * Pago del mes: lo que ganó la persona, lo que se le descuenta, lo que recibe y
 * lo que aporta el empleador. Toda la matemática sale de data/calc.ts.
 */
import { useState } from 'react';
import { Aviso } from '@/components/workspace/pyme/ui';
import { normativaVigente } from '../data/normativa2026';
import { formatRate, liquidarMes, recargoDominicalVigente } from '../data/calc';
import { CampoNumero, Cuadro, Fila, Formulario, Pantalla } from '../design/primitives';
import { NotasCalculo, SelectorPeriodo, periodoInicial } from './Periodo';

export function LiquidarMes() {
  const [fecha, setFecha] = useState<string>(periodoInicial);
  const N = normativaVigente(fecha);
  // Sin sueldo escrito, el mínimo del año del periodo.
  const [salarioEscrito, setSalario] = useState<number | null>(null);
  const salario = salarioEscrito ?? N.SMMLV;
  const [diasTrabajados, setDiasTrabajados] = useState(30);
  const [horasExtraDiurnas, setHorasExtraDiurnas] = useState(0);
  const [domingosTrabajados, setDomingosTrabajados] = useState(0);
  const [otrosDescuentos, setOtrosDescuentos] = useState(0);

  // La hora extra va sobre el salario de la persona, no sobre el mínimo
  // (contab-nomina-22 c).
  const r = liquidarMes({ fecha, salario, diasTrabajados, horasExtraDiurnas, domingosTrabajados, otrosDescuentos });
  const { pilaEmpleado: suyo, pilaEmpleador: patron } = r;
  const { EXONERACION: ex, PILA } = N;

  // Con exoneración parcial (2027, > 3 SMMLV) la tarifa es sobre el exceso.
  const marginal = patron.exoneracionParcial ? ex.marginal : null;
  const tarifas = marginal ?? {
    salud: PILA.salud.empleador,
    sena: PILA.sena.empleador,
    icbf: PILA.icbf.empleador,
  };
  const notaExceso = marginal ? `Sólo sobre lo que pasa de ${ex.umbralSmmlv} mínimos` : undefined;

  return (
    <Pantalla titulo="El pago del mes" bajada="Lo que recibe la persona y lo que le cuesta a usted.">
      <Formulario>
        <SelectorPeriodo fecha={fecha} onChange={setFecha} />
        <CampoNumero rotulo="Sueldo del mes" valor={salario} onChange={setSalario} />
        <CampoNumero rotulo="Días trabajados" valor={diasTrabajados} onChange={setDiasTrabajados} />
        <CampoNumero rotulo="Horas extra de día" valor={horasExtraDiurnas} onChange={setHorasExtraDiurnas} />
        <CampoNumero rotulo="Domingos y festivos" valor={domingosTrabajados} onChange={setDomingosTrabajados} />
        <CampoNumero
          rotulo="Otros descuentos"
          ayuda="Préstamos o adelantos que ya le dio."
          valor={otrosDescuentos}
          onChange={setOtrosDescuentos}
        />
      </Formulario>

      <Cuadro titulo="Lo que ganó" bajada="En la nómina se llama «devengado».">
        <Fila rotulo="Sueldo" valor={r.sueldoProrrateado} />
        {r.auxProrrateado > 0 && (
          <Fila rotulo="Auxilio de transporte" nota="No es salario, pero se paga" valor={r.auxProrrateado} />
        )}
        {r.extras > 0 && <Fila rotulo="Horas extra de día" nota="CST art. 168" valor={r.extras} />}
        {r.dominicales > 0 && (
          <Fila
            rotulo="Domingos y festivos"
            nota={`Recargo del ${formatRate(recargoDominicalVigente(fecha))} (Ley 2466/2025)`}
            valor={r.dominicales}
          />
        )}
        <Fila rotulo="Total ganado" valor={r.devengado} total />
      </Cuadro>

      <Cuadro titulo="Lo que se le descuenta" bajada="Sus aportes a la PILA (Ley 100/1993).">
        <Fila rotulo={`Salud, ${formatRate(suyo.tarifaSalud)}`} valor={suyo.salud} />
        <Fila rotulo={`Pensión, ${formatRate(PILA.pension.empleado)}`} valor={suyo.pension} />
        {suyo.fsp !== 0 && (
          <Fila
            rotulo="Fondo de Solidaridad Pensional"
            nota="Desde 4 mínimos (Ley 797/2003)"
            valor={suyo.fsp}
          />
        )}
        {otrosDescuentos > 0 && <Fila rotulo="Otros descuentos" valor={otrosDescuentos} />}
        <Fila rotulo="Lo que recibe la persona" valor={r.neto} total />
      </Cuadro>

      <NotasCalculo notas={r.notas} />

      <Cuadro titulo="Lo que aporta usted" bajada="Se paga en la PILA; el día depende de su NIT.">
        <Fila
          rotulo={patron.exentoParafiscal ? 'Salud' : `Salud, ${formatRate(tarifas.salud)}`}
          nota={patron.exentoParafiscal ? 'Exonerada, con SENA e ICBF' : notaExceso}
          valor={patron.salud}
        />
        <Fila rotulo={`Pensión, ${formatRate(PILA.pension.empleador)}`} valor={patron.pension} />
        <Fila rotulo={`ARL, ${formatRate(PILA.arlClaseI.empleador)}`} nota="Riesgo I" valor={patron.arl} />
        <Fila rotulo={`Caja de compensación, ${formatRate(PILA.ccf.empleador)}`} valor={patron.ccf} />
        {patron.exentoParafiscal ? (
          <Fila
            rotulo="SENA e ICBF"
            nota={`Exento por ganar ${ex.incluyeUmbral ? 'hasta' : 'menos de'} ${ex.umbralSmmlv} mínimos (${ex.norma})`}
            valor={0}
          />
        ) : (
          <>
            <Fila rotulo={`SENA, ${formatRate(tarifas.sena)}`} nota={notaExceso} valor={patron.sena} />
            <Fila rotulo={`ICBF, ${formatRate(tarifas.icbf)}`} nota={notaExceso} valor={patron.icbf} />
          </>
        )}
        <Fila rotulo="Total de sus aportes" valor={patron.total} total />
      </Cuadro>

      <Cuadro titulo="Lo que le cuesta este mes">
        <Fila rotulo="Lo que ganó más sus aportes" valor={r.costoReal} total />
      </Cuadro>

      <Aviso>
        <p className="font-semibold">Si estuvo incapacitado</p>
        <p>
          Por enfermedad común, los 2 primeros días los paga usted al 66,67 % del sueldo del día; desde el tercero
          responde la EPS. Un accidente de trabajo se liquida distinto: consúltelo, no lo calcule aquí.
        </p>
      </Aviso>
    </Pantalla>
  );
}
