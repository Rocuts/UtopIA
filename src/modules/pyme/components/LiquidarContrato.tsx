'use client';
/**
 * LiquidarContrato — calculadora de liquidación definitiva: cuánto se le debe
 * a alguien cuando se va (renuncia, despido, mutuo acuerdo o justa causa).
 *
 * Sub-vista empujada desde "Mi equipo" → lleva botón Atrás arriba. Header verde,
 * inputs de sueldo/antigüedad/causa, resultado concepto por concepto y total
 * oscuro con monto en oro. Texto en español de barrio; la norma va como nota
 * gris pequeña.
 */
import React, { useState } from 'react';
import { PYME } from '../design/tokens';
import { valorParaLiquidar } from '@/lib/normativa/parametros-anuales';
import {
  liquidacionContrato,
  type CausaTerminacion,
  type ConceptoLiquidacion,
} from '../data/calc';
import { CampoFecha, NotasCalculo, periodoInicial } from './Periodo';
import {
  SectionHeader,
  Card,
  KVRow,
  Money,
  Alert,
  TotalCard,
  AIBubble,
  PillButton,
  FieldLabel,
  NumberInput,
  Segmented,
  NotaNormativa,
  Stack,
} from '../design/primitives';
import type { ScreenProps } from './PymeShell';

const CAUSAS: { value: CausaTerminacion; label: string }[] = [
  { value: 'renuncia', label: 'Renunció' },
  { value: 'despido_sin_justa_causa', label: 'Despido' },
  { value: 'mutuo_acuerdo', label: 'Mutuo' },
  { value: 'justa_causa', label: 'Con justa causa' },
];

const CONCEPTOS: Record<ConceptoLiquidacion, string> = {
  cesantias: 'Cesantías',
  intereses_cesantias: 'Intereses de cesantías',
  prima: 'Prima proporcional',
  vacaciones: 'Vacaciones',
  indemnizacion: 'Indemnización por despido',
};

export function LiquidarContrato({ go }: ScreenProps) {
  const [fechaRetiro, setFechaRetiro] = useState<string>(periodoInicial);
  const [fechaIngreso, setFechaIngreso] = useState<string>(
    () => `${Number(periodoInicial().slice(0, 4))}-01-01`,
  );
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
  const tieneIndemnizacion = causa === 'despido_sin_justa_causa';

  return (
    <Stack gap={12}>
      <div>
        <PillButton tone="neutral" onClick={() => go('equipo')}>
          ← Volver
        </PillButton>
      </div>

      <SectionHeader
        icon="📄"
        title="Liquidar a alguien"
        subtitle="Cuánto se le debe cuando se va"
      />

      {/* Inputs */}
      <Card pad="0.85rem">
        <Stack gap={12}>
          <div style={{ color: PYME.greenDark, fontSize: 13, fontWeight: 800 }}>
            ¿Quién se va y desde cuándo?
          </div>

          <CampoFecha
            label="Día en que entró"
            fecha={fechaIngreso}
            max={fechaRetiro}
            onChange={(f) => f <= fechaRetiro && setFechaIngreso(f)}
          />
          <CampoFecha
            label="Último día que trabaja"
            fecha={fechaRetiro}
            onChange={(f) => f >= fechaIngreso && setFechaRetiro(f)}
          />
          <NotaNormativa>
            {r.diasTotales} días en total, contando meses de 30 días
          </NotaNormativa>

          <div>
            <FieldLabel>{cruzaAnio ? `Sueldo en ${anioRetiro}` : 'Sueldo'}</FieldLabel>
            <NumberInput value={salario} onChange={setSalario} step={50_000} />
          </div>

          {cruzaAnio && (
            <div>
              <FieldLabel>Sueldo hasta diciembre de {anioRetiro - 1}</FieldLabel>
              <NumberInput value={salarioAnterior} onChange={setSalarioAnterior} step={50_000} />
              <div style={{ marginTop: 4 }}>
                <NotaNormativa>
                  las cesantías de {anioRetiro - 1} se liquidan con el sueldo de ese año
                </NotaNormativa>
              </div>
            </div>
          )}

          <div>
            <FieldLabel>Días de vacaciones que ya tomó</FieldLabel>
            <NumberInput
              value={vacacionesTomadas}
              onChange={setVacacionesTomadas}
              suffix="hábiles"
            />
          </div>

          <div>
            <FieldLabel>¿Por qué se va?</FieldLabel>
            <Segmented<CausaTerminacion> options={CAUSAS} value={causa} onChange={setCausa} />
          </div>
        </Stack>
      </Card>

      {/* Resultado */}
      <Card pad="0.85rem">
        <div style={{ color: PYME.greenDark, fontSize: 13, fontWeight: 800, marginBottom: 4 }}>
          Lo que se le debe
        </div>

        {r.lineas.map((l) => (
          <KVRow
            key={`${l.concepto}-${l.desde}`}
            label={
              ['cesantias', 'intereses_cesantias'].includes(l.concepto)
                ? `${CONCEPTOS[l.concepto]} ${l.anio}`
                : CONCEPTOS[l.concepto]
            }
            nota={`${l.dias} días · ${l.norma}`}
          >
            {l.valor === null ? (
              <span style={{ color: PYME.navy, fontWeight: 700 }}>N/D</span>
            ) : (
              <Money value={l.valor} kind={l.concepto === 'indemnizacion' ? 'neg' : 'ink'} />
            )}
          </KVRow>
        ))}

        {!tieneIndemnizacion && (
          <div style={{ marginTop: 10 }}>
            <Alert variant="green" icon="✅" title="Sin indemnización, y está bien">
              Como{' '}
              {causa === 'renuncia'
                ? 'renunció por su cuenta'
                : 'no fue un despido sin justa causa'}
              , no hay que pagar indemnización. Eso es lo normal.
            </Alert>
          </div>
        )}

        <KVRow label="Total a pagar" emphasis>
          {r.total === null ? (
            <span style={{ color: PYME.navy, fontWeight: 800 }}>N/D</span>
          ) : (
            <Money value={r.total} kind="total" />
          )}
        </KVRow>
      </Card>

      {r.total !== null && (
        <TotalCard
          label="En total, la liquidación queda en"
          value={r.total}
          hint={
            tieneIndemnizacion ? 'incluye la indemnización por despido' : 'sin indemnización'
          }
        />
      )}

      <NotasCalculo notas={r.notas} />

      <AIBubble title="¿Dudas con la liquidación?" onAsk={() => go('equipo')}>
        Escríbele como le hablarías a tu contador de confianza: «¿y si lo despido sin justa
        causa cuánto cambia?» y la IA te lo compara, con plata, sin palabras raras.
      </AIBubble>
    </Stack>
  );
}

export default LiquidarContrato;
