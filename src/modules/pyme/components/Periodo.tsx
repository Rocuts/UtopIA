'use client';
/**
 * Periodo — selector del mes que se liquida y aviso de los cambios que vienen.
 * Las cifras de cada pantalla salen del periodo elegido, nunca de un año fijo.
 */
import { Aviso, CAMPO } from '@/components/workspace/pyme/ui';
import { Campo } from '../design/primitives';
import { aniosTabulados } from '@/lib/normativa/parametros-anuales';
import { cambiosLaboralesProximos, fechaISO } from '@/lib/payroll/normativa-laboral';

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** «julio de 2027» a partir de una fecha AAAA-MM-DD. */
export function nombrePeriodo(fecha: string): string {
  return `${MESES[Number(fecha.slice(5, 7)) - 1]} de ${fecha.slice(0, 4)}`;
}

/** Hoy, o el último mes con normativa si el año en curso aún no la tiene. */
export function periodoInicial(): string {
  const hoy = fechaISO();
  const anios = aniosTabulados('SMMLV');
  const ultimo = anios[anios.length - 1];
  return Number(hoy.slice(0, 4)) > ultimo ? `${ultimo}-12-31` : hoy;
}

/** true si el año de la fecha tiene salario mínimo tabulado. */
function periodoConNorma(fecha: string): boolean {
  return aniosTabulados('SMMLV').includes(Number(fecha.slice(0, 4)));
}

export function SelectorPeriodo({
  fecha,
  onChange,
  label = 'Mes',
}: {
  fecha: string;
  /** Recibe el último día del mes elegido: la franja vigente al cierre. */
  onChange: (fecha: string) => void;
  label?: string;
}) {
  const anios = aniosTabulados('SMMLV');
  return (
    <Campo rotulo={label}>
      {(id) => (
        <input
          id={id}
          type="month"
          value={fecha.slice(0, 7)}
          min={`${anios[0]}-01`}
          max={`${anios[anios.length - 1]}-12`}
          onChange={(e) => {
            const mes = e.target.value;
            if (!/^\d{4}-\d{2}$/.test(mes) || !periodoConNorma(mes)) return;
            const [y, m] = mes.split('-').map(Number);
            const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
            onChange(`${mes}-${ultimo}`);
          }}
          className={CAMPO}
        />
      )}
    </Campo>
  );
}

export function CampoFecha({
  label,
  fecha,
  onChange,
  max,
}: {
  label: string;
  fecha: string;
  onChange: (fecha: string) => void;
  max?: string;
}) {
  return (
    <Campo rotulo={label}>
      {(id) => (
        <input
          id={id}
          type="date"
          value={fecha}
          max={max}
          onChange={(e) => {
            if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) onChange(e.target.value);
          }}
          className={CAMPO}
        />
      )}
    </Campo>
  );
}

/** Cambios con fecha posterior al periodo que se está viendo. */
export function CambiosProximos({ fecha }: { fecha: string }) {
  const cambios = cambiosLaboralesProximos(fecha);
  if (cambios.length === 0) return null;
  return (
    <Aviso>
      <p className="font-semibold">Cambios que vienen</p>
      <ul className="mt-1 space-y-1">
        {cambios.map((c) => (
          <li key={c.desde}>
            Desde el {Number(c.desde.slice(8))} de {nombrePeriodo(c.desde)}: {c.es}
          </li>
        ))}
      </ul>
    </Aviso>
  );
}

/** Advertencias del cálculo (componentes N/D, normas por verificar). */
export function NotasCalculo({ notas }: { notas: string[] }) {
  if (notas.length === 0) return null;
  return (
    <Aviso>
      <p className="font-semibold">Tenga en cuenta</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {notas.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </Aviso>
  );
}
