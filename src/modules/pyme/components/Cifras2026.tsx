'use client';
/**
 * Cifras2026 — tabla de referencia normativa del periodo elegido (el nombre del
 * archivo es histórico: las cifras siguen al mes seleccionado): lo básico del sueldo, lo que se aporta (PILA), horas extra y recargos,
 * y los topes que conviene tener a la mano.
 *
 * Pantalla de solo lectura. Reproduce el lenguaje visual de MiEquipoNomina
 * (header verde, cards tituladas con KVRow, montos en DM Mono) y deriva TODO
 * número de `normativaVigente(fecha)` y calc — nunca formatea a mano.
 *
 * Texto en español de barrio; la norma va como nota gris pequeña.
 */
import React, { useState } from 'react';
import { PYME } from '../design/tokens';
import { normativaVigente } from '../data/normativa2026';
import { formatCOP, formatRate, recargosHora, recargosVigentes } from '../data/calc';
import { TRAMOS_SALUD_DEPENDIENTE_2027 } from '@/lib/payroll/normativa-laboral';
import { CambiosProximos, SelectorPeriodo, nombrePeriodo, periodoInicial } from './Periodo';
import {
  SectionHeader,
  Card,
  KVRow,
  Money,
  Rate,
  AIBubble,
  Stack,
  NotaNormativa,
  monoFont,
} from '../design/primitives';
import type { ScreenProps } from './PymeShell';

/** Título verde de cada card de referencia. */
function CardTitulo({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        color: PYME.greenDark,
        fontSize: 13,
        fontWeight: 800,
        lineHeight: 1.2,
        marginBottom: 2,
      }}
    >
      {children}
    </div>
  );
}

/** Bajada barrio de la card (gris, debajo del título). */
function CardBajada({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ color: PYME.textSec, fontSize: 10.5, lineHeight: 1.35, marginBottom: 2 }}>
      {children}
    </div>
  );
}

/** Etiqueta gris "patrón" / "trabajador" al lado de una tasa. */
function QuienPaga({ children }: { children: React.ReactNode }) {
  return (
    <span style={{ color: PYME.textHint, fontSize: 10, fontWeight: 700 }}>{children}</span>
  );
}

/** Separador gris ("/" o "+") entre dos tasas. */
function SepTasa({ children }: { children: React.ReactNode }) {
  return <span style={{ color: PYME.textHint, fontSize: 11 }}>{children}</span>;
}

const tasaRowStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
};

export function Cifras2026({ go }: ScreenProps) {
  const [fecha, setFecha] = useState<string>(periodoInicial);
  const N = normativaVigente(fecha);
  const hora = recargosHora(fecha);
  const r = recargosVigentes(fecha);
  const ex = N.EXONERACION;
  const saludPorTramos = ex.marginal !== null; // mismo cambio: Ley 2646 de 2026
  const saludMax = TRAMOS_SALUD_DEPENDIENTE_2027[TRAMOS_SALUD_DEPENDIENTE_2027.length - 1].tarifa;

  return (
    <Stack gap={12}>
      <SectionHeader
        icon="📊"
        title={`Las cifras del ${N.ANIO}`}
        subtitle={`Vigentes en ${nombrePeriodo(fecha)}, en plata`}
      />

      <Card>
        <SelectorPeriodo fecha={fecha} onChange={setFecha} label="¿Qué mes quiere ver?" />
      </Card>

      <CambiosProximos fecha={fecha} />

      {/* ── Lo básico del sueldo ── */}
      <Card>
        <CardTitulo>Lo básico del sueldo</CardTitulo>
        <Stack gap={0}>
          <KVRow label="Sueldo mínimo" nota={N.NORMAS.SMMLV}>
            <Money value={N.SMMLV} kind="navy" />
          </KVRow>
          <KVRow label="Auxilio de transporte" nota={`si gana hasta 2 mínimos · ${N.NORMAS.AUX_TRANSPORTE}`}>
            <Money value={N.AUX_TRANSPORTE} kind="navy" />
          </KVRow>
          <KVRow label="Mínimo en la mano (sueldo + aux)" emphasis>
            <Money value={N.TOTAL_MINIMO} kind="total" />
          </KVRow>
          <KVRow label="Jornada de la semana" nota="Ley 2101/2021">
            <span style={{ ...monoFont, color: PYME.navy, fontSize: 14, fontWeight: 600 }}>
              {N.JORNADA_SEMANAL} h
            </span>
          </KVRow>
          <KVRow label="Lo que vale una hora normal" nota={`mínimo ÷ ${N.HORAS_MES} horas/mes`}>
            <Money value={N.HORA_ORDINARIA} kind="navy" />
          </KVRow>
        </Stack>
      </Card>

      {/* ── Lo que se aporta cada mes (la norma "PILA" va como nota) ── */}
      <Card>
        <CardTitulo>Lo que se aporta cada mes</CardTitulo>
        <CardBajada>Lo que sale del bolsillo de cada uno, mes a mes.</CardBajada>
        <div style={{ marginBottom: 4 }}>
          <NotaNormativa>En el banco esto aparece como «PILA» · planilla de aportes</NotaNormativa>
        </div>
        <Stack gap={0}>
          <KVRow
            label="Salud"
            nota={
              saludPorTramos
                ? `trabajador: ${formatRate(N.PILA.salud.empleado)} hasta 3 mínimos y hasta ${formatRate(saludMax)} si gana más · Ley 2646/2026`
                : 'Ley 100/1993 Art.204'
            }
          >
            <span style={tasaRowStyle}>
              <Rate value={N.PILA.salud.empleador} />
              <QuienPaga>patrón</QuienPaga>
              <SepTasa>/</SepTasa>
              <Rate value={N.PILA.salud.empleado} color={PYME.greenLight} />
              <QuienPaga>trabajador</QuienPaga>
            </span>
          </KVRow>
          <KVRow label="Pensión" nota="Ley 100/1993 Art.20">
            <span style={tasaRowStyle}>
              <Rate value={N.PILA.pension.empleador} />
              <QuienPaga>patrón</QuienPaga>
              <SepTasa>/</SepTasa>
              <Rate value={N.PILA.pension.empleado} color={PYME.greenLight} />
              <QuienPaga>trabajador</QuienPaga>
            </span>
          </KVRow>
          <KVRow label="ARL (riesgo I)" nota="Decreto 1772/1994">
            <span style={tasaRowStyle}>
              <Rate value={N.PILA.arlClaseI.empleador} />
              <QuienPaga>patrón</QuienPaga>
            </span>
          </KVRow>
          <KVRow label="Caja de compensación" nota="Ley 21/1982">
            <span style={tasaRowStyle}>
              <Rate value={N.PILA.ccf.empleador} />
              <QuienPaga>patrón</QuienPaga>
            </span>
          </KVRow>
          <KVRow
            label="SENA + ICBF"
            nota={
              ex.marginal
                ? `sin salud, SENA ni ICBF hasta ${ex.umbralSmmlv} mínimos; por encima, ${formatRate(ex.marginal.salud + ex.marginal.icbf + ex.marginal.sena)} sólo sobre el exceso · ${ex.norma}`
                : `sin salud, SENA ni ICBF si gana menos de ${ex.umbralSmmlv} mínimos · ${ex.norma}`
            }
          >
            <span style={tasaRowStyle}>
              <Rate value={N.PILA.sena.empleador} />
              <SepTasa>+</SepTasa>
              <Rate value={N.PILA.icbf.empleador} />
              <QuienPaga>patrón</QuienPaga>
            </span>
          </KVRow>
        </Stack>
      </Card>

      {/* ── Horas extra y recargos ── */}
      <Card>
        <CardTitulo>Horas extra y recargos</CardTitulo>
        <CardBajada>Si te toca pagar horas de más.</CardBajada>
        <Stack gap={0}>
          <KVRow label="Hora extra de día" nota={`+${formatRate(r.heDiurna)} · Art. 168 CST`}>
            <Money value={hora.extraDiurna} kind="navy" />
          </KVRow>
          <KVRow label="Hora extra de noche" nota={`+${formatRate(r.heNocturna)}`}>
            <Money value={hora.extraNocturna} kind="navy" />
          </KVRow>
          <KVRow label="Hora normal de noche" nota={`recargo +${formatRate(r.recargoNocturno)} desde las 7 p. m., no es extra`}>
            <Money value={hora.nocturna} kind="navy" />
          </KVRow>
          <KVRow label="Domingo o festivo de día" nota={`+${formatRate(r.dominicalDiurno)} · Ley 2466/2025`}>
            <Money value={hora.dominicalDiurna} kind="navy" />
          </KVRow>
          <KVRow label="Extra de noche en domingo" nota={`+${formatRate(r.heDominicalNocturna)}`}>
            <Money value={hora.extraDominicalNocturna} kind="navy" />
          </KVRow>
        </Stack>
      </Card>

      {/* ── Topes que conviene saber ── */}
      <Card>
        <CardTitulo>Topes que conviene saber</CardTitulo>
        <Stack gap={0}>
          <KVRow label="Tope para dar auxilio" nota="2 SMMLV">
            <Money value={N.LIM_AUX_TRANSPORTE} kind="navy" />
          </KVRow>
          <KVRow
            label="Tope para no pagar salud, SENA ni ICBF"
            nota={`${ex.umbralSmmlv} SMMLV · ${ex.norma}`}
          >
            <Money value={N.LIM_EXENTO_PARAFISCAL} kind="navy" />
          </KVRow>
          <KVRow
            label="UVT (para impuestos)"
            nota={
              N.UVT === null
                ? `sin resolución expedida${N.UVT_PROYECTO ? `; el proyecto de la DIAN propone ${formatCOP(N.UVT_PROYECTO)}` : ''}`
                : N.NORMAS.UVT
            }
          >
            {N.UVT === null ? (
              <span style={{ ...monoFont, color: PYME.navy, fontSize: 14, fontWeight: 600 }}>N/D</span>
            ) : (
              <Money value={N.UVT} kind="navy" />
            )}
          </KVRow>
        </Stack>
      </Card>

      <AIBubble title="¿No te cuadra alguna cifra?" onAsk={() => go('equipo')}>
        Si ves un número que no te suena, escríbele a la IA: «¿de dónde sale el mínimo en la mano?»
        o «¿por qué pago tanto de salud?» y te lo desmenuza con plata, sin palabras raras.
      </AIBubble>
    </Stack>
  );
}

export default Cifras2026;
