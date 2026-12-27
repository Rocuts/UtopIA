'use client';

/**
 * Empleados (/workspace/pyme/empleados): cuánto cuesta cada persona al mes y
 * cuánto separar para la PILA, con datos de GET/POST /api/pyme/empleados y el
 * costo que calcula el servidor (src/lib/payroll).
 *
 * Art. 114-1 E.T.: la exoneración de salud, SENA e ICBF depende de la condición
 * del EMPLEADOR, que se declara aquí (GET/PUT /api/pyme/empleador). Sin
 * declararla se liquida sin exoneración y se muestra el ahorro posible.
 */
import { Fragment, useCallback, useId, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLanguage } from '@/context/LanguageContext';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { valorParaLiquidar } from '@/lib/normativa/parametros-anuales';
import { anioDe } from '@/lib/payroll/normativa-laboral';
import type {
  AporteIndependienteBreakdown,
  CostoEmpleadoBreakdown,
} from '@/lib/payroll/prestaciones';
import { CifrasLaboralesPanel } from '@/components/workspace/pyme/CifrasLaboralesPanel';
import {
  employerSelectValue,
  estado114Text,
  parseEmployerSelect,
  salarioIntegralInvalido,
  salarioIntegralMinimoCop,
} from '@/components/workspace/pyme/empleados-display';
import { conTextosDelAnio, textosNorma } from '@/components/workspace/pyme/empleados-norma';
import { PymeSubpageShell } from '@/components/workspace/pyme/PymeSubpageShell';
import {
  CAMPO,
  Cargando,
  ErrorDeCarga,
  ETIQUETA,
  ENLACE_SUELTO,
  cop,
  mayuscula,
  type Idioma,
} from '@/components/workspace/pyme/ui';

// ─── Forma de /api/pyme/empleados ────────────────────────────────────────────

interface EmpleadoWire {
  empleado: {
    id: string;
    nombre: string;
    tipo: 'empleado' | 'dueno';
    cargo: string | null;
    tipoContrato: string | null;
    salarioCop: number;
    salarioIntegral?: boolean | null;
    eps: string | null;
    afp: string | null;
    arl: string | null;
    arlClase: number | null;
  };
  costo:
    | { kind: 'empleado'; data: CostoEmpleadoBreakdown }
    | { kind: 'dueno'; data: AporteIndependienteBreakdown };
}

interface Nomina {
  empleados: EmpleadoWire[];
  empleador114_1: boolean | null;
}

const NOMINA_VACIA: Nomina = { empleados: [], empleador114_1: null };

async function fetchNomina(signal: AbortSignal): Promise<Nomina> {
  const res = await fetch('/api/pyme/empleados', { signal });
  const json = (await res.json()) as {
    ok: boolean;
    empleados?: EmpleadoWire[];
    empleador114_1?: boolean | null;
  };
  if (!res.ok || !json.ok || !json.empleados) throw new Error('load_failed');
  return { empleados: json.empleados, empleador114_1: json.empleador114_1 ?? null };
}

/** Seguridad social y parafiscales a cargo del empleador. */
const pilaDe = (d: CostoEmpleadoBreakdown) =>
  d.pensionCop + d.saludCop + d.arlCop + d.cajaCop + d.senaCop + d.icbfCop;

const CONTRATO: Record<string, Record<Idioma, string>> = {
  fijo: { es: 'contrato a término fijo', en: 'fixed-term contract' },
  indefinido: { es: 'contrato a término indefinido', en: 'open-ended contract' },
  obra_labor: { es: 'contrato por obra o labor', en: 'project contract' },
};

const RIESGOS = ['I', 'II', 'III', 'IV', 'V'] as const;

function resumenPersona(e: EmpleadoWire['empleado'], idioma: Idioma): string {
  if (e.tipo === 'dueno') {
    return idioma === 'es'
      ? 'Cotiza como independiente, sobre el 40 % de su ingreso'
      : 'Contributes as self-employed, on 40% of income';
  }
  const partes = [e.cargo, e.tipoContrato && CONTRATO[e.tipoContrato]?.[idioma]].filter(Boolean);
  return mayuscula(partes.join(', ') || (idioma === 'es' ? 'Empleado' : 'Employee'));
}

// ─── Detalle de una persona ──────────────────────────────────────────────────

function Desglose({ filas, total }: { filas: [string, string][]; total: [string, string] }) {
  return (
    <table className="tabla max-w-xl">
      <tbody className="text-md">
        {filas.map(([rotulo, valor]) => (
          <tr key={rotulo}>
            <th scope="row">{rotulo}</th>
            <td className="cifra">{valor}</td>
          </tr>
        ))}
        <tr className="total">
          <th scope="row">{total[0]}</th>
          <td className="cifra">{total[1]}</td>
        </tr>
      </tbody>
    </table>
  );
}

function Notas({ notas, titulo }: { notas: string[]; titulo: string }) {
  if (notas.length === 0) return null;
  return (
    <div className="max-w-2xl text-sm text-n-700">
      <p className="font-semibold text-n-1000">{titulo}</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {notas.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  );
}

function DetalleDueno({ d }: { d: AporteIndependienteBreakdown }) {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const et = t.pyme.empleados;
  return (
    <>
      <Desglose
        filas={[
          [es ? 'Ingreso mensual estimado' : 'Estimated monthly income', cop(d.ingresoMensualCop, language)],
          [
            es ? 'Base de cotización (40 %, piso 1 SMMLV)' : 'Contribution base (40%, floor 1 minimum wage)',
            cop(d.baseCotizacionCop, language),
          ],
          [es ? 'Salud (12,5 %)' : 'Health (12.5%)', cop(d.saludCop, language)],
          [es ? 'Pensión (16 %)' : 'Pension (16%)', cop(d.pensionCop, language)],
          [et.fspLabel, cop(d.fondoSolidaridadCop, language)],
        ]}
        total={[es ? 'Su aporte mensual' : 'Your monthly contribution', cop(d.totalMensualCop, language)]}
      />
      {d.totalIncompleto && (
        <p className="text-md font-semibold text-n-1000">
          {d.totalMensualCop === null ? textosNorma(language).saludND : et.totalIncompleto}
        </p>
      )}
      <Notas notas={d.notas} titulo={et.notasTitle} />
    </>
  );
}

function DetalleEmpleado({
  empleado: e,
  d,
  onChanged,
}: {
  empleado: EmpleadoWire['empleado'];
  d: CostoEmpleadoBreakdown;
  onChanged: () => void;
}) {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const et = conTextosDelAnio(t.pyme.empleados, language, d.anio);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleIntegral = async (checked: boolean) => {
    if (salarioIntegralInvalido('empleado', e.salarioCop, checked)) {
      setError(et.salarioIntegralMin.replace('{min}', cop(salarioIntegralMinimoCop(), language)));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/pyme/empleados/${e.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ salarioIntegral: checked }),
      });
      if (!res.ok) throw new Error('patch_failed');
      onChanged();
    } catch {
      setError(et.salarioIntegralSaveError);
    } finally {
      setSaving(false);
    }
  };

  const exonerado = d.exoneracion114_1Estado === 'aplicada' ? ` (${et.exoneradoTag})` : '';
  return (
    <>
      <Desglose
        filas={[
          [es ? 'Salario' : 'Salary', cop(d.salarioCop, language)],
          [
            es ? 'Seguridad social y parafiscales (PILA)' : 'Social security and payroll contributions (PILA)',
            cop(pilaDe(d), language),
          ],
          [
            es ? 'Prima, cesantías, intereses y vacaciones' : 'Bonus, severance, interest and vacation',
            cop(d.primaCop + d.cesantiasCop + d.interesesCesantiasCop + d.vacacionesCop, language),
          ],
        ]}
        total={[
          (es ? 'Le cuesta al mes, estimado' : 'Estimated monthly cost') + exonerado,
          cop(d.totalMensualCop, language),
        ]}
      />
      <p className="max-w-2xl text-md text-n-700">
        {estado114Text(d.exoneracion114_1Estado, d.ahorroPotencial114_1Cop, et, (n) => cop(n, language))}
      </p>
      <p className="max-w-2xl text-md text-n-700">
        EPS: {e.eps ?? et.notAvailable}. {es ? 'Pensión' : 'Pension'}: {e.afp ?? et.notAvailable}. ARL:{' '}
        {e.arl ?? et.notAvailable}, {es ? 'riesgo' : 'risk'} {RIESGOS[(e.arlClase ?? 1) - 1]}.
      </p>
      <Notas notas={d.notas} titulo={et.notasTitle} />
      <CasillaIntegral checked={e.salarioIntegral === true} disabled={saving} onChange={(v) => void toggleIntegral(v)} />
      {error && <p role="alert" className="text-md text-danger">{error}</p>}
    </>
  );
}

function CasillaIntegral({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  const et = useLanguage().t.pyme.empleados;
  return (
    <label className="flex max-w-xl items-start gap-3 py-1 text-md text-n-1000">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-5 w-5 shrink-0 accent-n-900"
      />
      <span>
        <span className="font-semibold">{et.salarioIntegral}</span>
        <span className="block text-sm text-n-700">{et.salarioIntegralHelp}</span>
      </span>
    </label>
  );
}

// ─── Alta ────────────────────────────────────────────────────────────────────

const EMPTY_FORM = {
  nombre: '',
  tipo: 'empleado' as 'empleado' | 'dueno',
  cargo: '',
  tipoContrato: 'fijo' as 'fijo' | 'indefinido' | 'obra_labor',
  salarioCop: '',
  salarioIntegral: false,
  eps: '',
  afp: '',
  arl: '',
  arlClase: 1,
};
type FormState = typeof EMPTY_FORM;

function AddForm({ onCreated, onCancel }: { onCreated: () => void; onCancel: () => void }) {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const et = t.pyme.empleados;
  const id = useId();
  const smmlv = valorParaLiquidar('SMMLV', anioDe());
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const empleado = form.tipo === 'empleado';

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const salario = Number(form.salarioCop.replace(/[^\d]/g, ''));
    if (!salario || salario <= 0) {
      setError(es ? 'Escriba el salario o ingreso mensual en pesos.' : 'Enter the monthly salary or income in pesos.');
      return;
    }
    if (salarioIntegralInvalido(form.tipo, salario, empleado && form.salarioIntegral)) {
      setError(et.salarioIntegralMin.replace('{min}', cop(salarioIntegralMinimoCop(), language)));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/pyme/empleados', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: form.nombre.trim(),
          tipo: form.tipo,
          cargo: form.cargo.trim() || undefined,
          tipoContrato: empleado ? form.tipoContrato : undefined,
          salarioCop: salario,
          salarioIntegral: form.tipo === 'empleado' ? form.salarioIntegral : false,
          eps: form.eps.trim() || undefined,
          afp: form.afp.trim() || undefined,
          arl: empleado ? form.arl.trim() || undefined : undefined,
          arlClase: empleado ? form.arlClase : undefined,
        }),
      });
      const json = (await res.json()) as { ok: boolean };
      if (!res.ok || !json.ok) throw new Error('request_failed');
      onCreated();
    } catch {
      setError(
        es ? 'No se pudo guardar. Revise los datos e intente de nuevo.' : 'It could not be saved. Check the data and try again.',
      );
      setSaving(false);
    }
  };

  const campo = (clave: keyof FormState, rotulo: string, control: (id: string) => ReactNode) => (
    <div>
      <label htmlFor={`${id}-${clave}`} className={ETIQUETA}>{rotulo}</label>
      {control(`${id}-${clave}`)}
    </div>
  );
  const texto = (clave: 'nombre' | 'cargo' | 'eps' | 'afp' | 'arl', rotulo: string, required = false) =>
    campo(clave, rotulo, (cid) => (
      <input
        id={cid}
        required={required}
        value={form[clave]}
        onChange={(e) => set(clave, e.target.value)}
        className={CAMPO}
      />
    ));
  const opcional = es ? ' (opcional)' : ' (optional)';

  return (
    <form
      onSubmit={submit}
      aria-label={es ? 'Agregar persona' : 'Add person'}
      className="mt-7 max-w-3xl rounded-md border border-n-300 p-5"
    >
      <h2 className="font-heading text-xl text-n-1000">{es ? 'Agregar persona' : 'Add person'}</h2>
      <div className="mt-4 grid gap-5 sm:grid-cols-2">
        {texto('nombre', es ? 'Nombre completo' : 'Full name', true)}
        {campo('tipo', es ? 'Tipo' : 'Type', (cid) => (
          <select
            id={cid}
            value={form.tipo}
            onChange={(e) => set('tipo', e.target.value as FormState['tipo'])}
            className={CAMPO}
          >
            <option value="empleado">{es ? 'Empleado con contrato' : 'Employee with contract'}</option>
            <option value="dueno">{es ? 'Dueño, independiente' : 'Owner, self-employed'}</option>
          </select>
        ))}
        {campo(
          'salarioCop',
          empleado
            ? es ? 'Salario al mes' : 'Monthly salary'
            : es ? 'Ingreso mensual estimado' : 'Estimated monthly income',
          (cid) => (
            <>
              <input
                id={cid}
                required
                inputMode="numeric"
                value={form.salarioCop}
                onChange={(e) => set('salarioCop', e.target.value)}
                aria-describedby={smmlv === null ? undefined : `${cid}-ayuda`}
                className={CAMPO}
              />
              {smmlv !== null && (
                <p id={`${cid}-ayuda`} className="mt-1.5 text-sm text-n-700">
                  {es ? `Salario mínimo de ${anioDe()}: ` : `${anioDe()} minimum wage: `}
                  {cop(smmlv, language)}
                </p>
              )}
            </>
          ),
        )}
        {texto('cargo', (es ? 'Cargo' : 'Position') + opcional)}
        {empleado && (
          <>
            {campo('tipoContrato', es ? 'Contrato' : 'Contract', (cid) => (
              <select
                id={cid}
                value={form.tipoContrato}
                onChange={(e) => set('tipoContrato', e.target.value as FormState['tipoContrato'])}
                className={CAMPO}
              >
                <option value="fijo">{es ? 'Término fijo' : 'Fixed term'}</option>
                <option value="indefinido">{es ? 'Término indefinido' : 'Open-ended'}</option>
                <option value="obra_labor">{es ? 'Obra o labor' : 'Project'}</option>
              </select>
            ))}
            {campo('arlClase', es ? 'Riesgo del trabajo (ARL)' : 'Work risk (ARL)', (cid) => (
              <select
                id={cid}
                value={form.arlClase}
                onChange={(e) => set('arlClase', Number(e.target.value))}
                className={CAMPO}
              >
                <option value={1}>{es ? 'I, oficinas y comercio (0,522 %)' : 'I, offices and retail (0.522%)'}</option>
                <option value={2}>{es ? 'II, manufactura liviana (1,044 %)' : 'II, light manufacturing (1.044%)'}</option>
                <option value={3}>{es ? 'III, manufactura media (2,436 %)' : 'III, medium manufacturing (2.436%)'}</option>
                <option value={4}>{es ? 'IV, transporte y afines (4,350 %)' : 'IV, transport and similar (4.350%)'}</option>
                <option value={5}>{es ? 'V, alto riesgo (6,960 %)' : 'V, high risk (6.960%)'}</option>
              </select>
            ))}
            {texto('eps', 'EPS' + opcional)}
            {texto('afp', (es ? 'Fondo de pensiones' : 'Pension fund') + opcional)}
            {texto('arl', 'ARL' + opcional)}
          </>
        )}
      </div>
      {empleado && (
        <div className="mt-5">
          <CasillaIntegral checked={form.salarioIntegral} onChange={(v) => set('salarioIntegral', v)} />
        </div>
      )}
      {error && <p role="alert" className="mt-4 text-md text-danger">{error}</p>}
      <div className="mt-5 flex flex-wrap gap-3">
        <Button type="submit" size="lg" loading={saving}>{es ? 'Guardar' : 'Save'}</Button>
        <Button type="button" variant="ghost" size="lg" disabled={saving} onClick={onCancel}>
          {es ? 'Cancelar' : 'Cancel'}
        </Button>
      </div>
    </form>
  );
}

// ─── Tabla de personas ───────────────────────────────────────────────────────

function TablaPersonas({ items, onChanged }: { items: EmpleadoWire[]; onChanged: () => void }) {
  const { language } = useLanguage();
  const es = language === 'es';
  const [abierta, setAbierta] = useState<string | null>(null);
  const [retirando, setRetirando] = useState(false);
  const [error, setError] = useState(false);
  const deDueno = items[0]?.empleado.tipo === 'dueno';
  const suma = items.reduce<number | null>((s, i) => {
    const v = i.costo.data.totalMensualCop;
    return s === null || v === null ? null : s + v;
  }, 0);

  const retirar = async (id: string) => {
    setRetirando(true);
    setError(false);
    try {
      const res = await fetch(`/api/pyme/empleados/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('delete_failed');
      onChanged();
    } catch {
      setError(true);
    } finally {
      setRetirando(false);
    }
  };

  return (
    <table className="tabla mt-2">
      <thead>
        <tr>
          <th scope="col">{es ? 'Persona' : 'Person'}</th>
          <th scope="col" className="cifra hidden sm:table-cell">
            {deDueno ? (es ? 'Ingreso' : 'Income') : es ? 'Salario' : 'Salary'}
          </th>
          <th scope="col" className="cifra">
            {deDueno ? (es ? 'Aporta al mes' : 'Contributes monthly') : es ? 'Le cuesta al mes' : 'Costs you monthly'}
          </th>
        </tr>
      </thead>
      <tbody className="text-md">
        {items.map(({ empleado: e, costo }) => {
          const open = abierta === e.id;
          return (
            <Fragment key={e.id}>
              <tr>
                <th scope="row">
                  <span className="text-lg font-semibold">{e.nombre}</span>
                  <span className="mt-0.5 block text-n-700">{resumenPersona(e, language)}</span>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setAbierta(open ? null : e.id)}
                    className={ENLACE_SUELTO}
                  >
                    {open ? (es ? 'Ocultar detalle' : 'Hide details') : es ? 'Ver detalle' : 'See details'}
                    <span className="sr-only"> {e.nombre}</span>
                  </button>
                </th>
                <td className="cifra hidden sm:table-cell">{cop(e.salarioCop, language)}</td>
                <td className="cifra font-semibold text-n-1000">{cop(costo.data.totalMensualCop, language)}</td>
              </tr>
              {open && (
                <tr>
                  <td colSpan={3} className="bg-n-50">
                    <div className="space-y-4 px-3 py-2 sm:px-5">
                      {costo.kind === 'dueno' ? (
                        <DetalleDueno d={costo.data} />
                      ) : (
                        <DetalleEmpleado empleado={e} d={costo.data} onChanged={onChanged} />
                      )}
                      <Button variant="secondary" loading={retirando} onClick={() => void retirar(e.id)}>
                        {es ? 'Retirar del registro' : 'Remove from the list'}
                      </Button>
                      {error && (
                        <p role="alert" className="text-md text-danger">
                          {es ? 'No se pudo retirar. Intente de nuevo.' : 'It could not be removed. Try again.'}
                        </p>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
        {items.length > 1 && (
          <tr className="total">
            <th scope="row">Total</th>
            <td className="cifra hidden sm:table-cell">
              {cop(items.reduce((s, i) => s + i.empleado.salarioCop, 0), language)}
            </td>
            <td className="cifra">{cop(suma, language)}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

// ─── Vista ───────────────────────────────────────────────────────────────────

export function MisEmpleadosView() {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const { data, loading, error, reload, setData } = useAsyncResource(fetchNomina);
  const { empleados: items, empleador114_1 } = data ?? NOMINA_VACIA;
  const [showForm, setShowForm] = useState(false);
  const [empleadorSaving, setEmpleadorSaving] = useState(false);
  const [empleadorError, setEmpleadorError] = useState<string | null>(null);

  // El año lo fija el cálculo del servidor; sin personas, el año en curso.
  const anio = items[0]?.costo.data.anio ?? anioDe();
  const et = conTextosDelAnio(t.pyme.empleados, language, anio);
  const recargar = useCallback(() => void reload({ silent: true }), [reload]);

  const saveEmpleador = async (value: boolean | null) => {
    setEmpleadorSaving(true);
    setEmpleadorError(null);
    try {
      const res = await fetch('/api/pyme/empleador', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ beneficiario114_1: value }),
      });
      const json = (await res.json()) as { ok: boolean; beneficiario114_1?: boolean | null };
      if (!res.ok || !json.ok) throw new Error('empleador_failed');
      setData((prev) => ({ ...(prev ?? NOMINA_VACIA), empleador114_1: json.beneficiario114_1 ?? null }));
      // El costo de cada persona depende de esta condición.
      await reload({ silent: true });
    } catch {
      setEmpleadorError(et.employerError);
    } finally {
      setEmpleadorSaving(false);
    }
  };

  const titulo = es ? 'Empleados' : 'Employees';
  if (!data) {
    return (
      <PymeSubpageShell>
        <SectionHeader titleAs="h1" title={titulo} />
        {loading ? (
          <Cargando />
        ) : (
          <ErrorDeCarga className="mt-6" idioma={language} onReintentar={() => void reload()}>
            {es
              ? 'No pudimos leer su equipo. Revise la conexión e intente de nuevo.'
              : 'We could not read your team. Check the connection and try again.'}
          </ErrorDeCarga>
        )}
      </PymeSubpageShell>
    );
  }

  const empleados = items.filter((i) => i.empleado.tipo === 'empleado');
  const duenos = items.filter((i) => i.empleado.tipo === 'dueno');
  const costos = empleados.flatMap((i) => (i.costo.kind === 'empleado' ? [i.costo.data] : []));
  const pilaTotal = costos.reduce((s, d) => s + pilaDe(d), 0);
  const cargaPromedio = costos.reduce((s, d) => s + d.cargaPct, 0) / (costos.length || 1);

  return (
    <PymeSubpageShell>
      <SectionHeader
        titleAs="h1"
        title={titulo}
        subtitle={
          empleados.length === 0
            ? es
              ? 'Agregue a su gente y le mostramos cuánto le cuesta cada persona y cuánto separar al mes para salud, pensión y ARL.'
              : 'Add your people to see what each one costs you and how much to set aside monthly for health, pension and ARL.'
            : es
              ? 'Lo que le cuesta cada persona al mes, con aportes y prestaciones.'
              : 'What each person costs you per month, with contributions and benefits.'
        }
        actions={
          !showForm && (
            <Button size="lg" onClick={() => setShowForm(true)}>
              {es ? 'Agregar persona' : 'Add person'}
            </Button>
          )
        }
      />

      {showForm && (
        <AddForm
          onCreated={() => {
            setShowForm(false);
            recargar();
          }}
          onCancel={() => setShowForm(false)}
        />
      )}

      <div className="mt-8 grid gap-x-14 gap-y-12 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="space-y-12">
          {empleados.length > 0 && (
            <section aria-labelledby="equipo">
              <h2 id="equipo" className="font-heading text-xl text-n-1000">{es ? 'Su equipo' : 'Your team'}</h2>
              <TablaPersonas items={empleados} onChanged={recargar} />
              <p className="mt-4 max-w-2xl text-md text-n-700">
                {es ? 'Para la PILA de este mes separe cerca de ' : 'For this month’s PILA set aside about '}
                <b className="text-n-1000">{cop(pilaTotal, language)}</b>
                {es
                  ? ' (seguridad social y parafiscales a su cargo). La fecha depende de su NIT. '
                  : ' (social security and payroll contributions paid by you). The date depends on your tax ID. '}
                {es ? 'Los aportes y prestaciones suman en promedio ' : 'Contributions and benefits add on average '}
                {Math.round(cargaPromedio * 100)}
                {es ? ' % sobre el salario.' : '% on top of the salary.'}
              </p>
            </section>
          )}

          {duenos.length > 0 ? (
            <section aria-labelledby="dueno">
              <h2 id="dueno" className="font-heading text-xl text-n-1000">{es ? 'Usted como dueño' : 'You as the owner'}</h2>
              <TablaPersonas items={duenos} onChanged={recargar} />
            </section>
          ) : (
            <p className="max-w-2xl text-md text-n-700">
              {es
                ? '¿Usted también cotiza? Agréguese con el tipo «Dueño, independiente» y le calculamos su aporte de salud y pensión sobre el 40 % de su ingreso.'
                : 'Do you contribute too? Add yourself as “Owner, self-employed” and we compute your health and pension contribution on 40% of your income.'}
            </p>
          )}

          <section aria-labelledby="condicion" className="max-w-2xl">
            <h2 id="condicion" className="font-heading text-xl text-n-1000">{et.employerTitle}</h2>
            <p className="mt-1 text-md leading-normal text-n-700">{et.employerHelp}</p>
            <label htmlFor="emp-114-1" className={`${ETIQUETA} mt-4`}>{et.employerLabel}</label>
            <select
              id="emp-114-1"
              value={employerSelectValue(empleador114_1)}
              disabled={empleadorSaving}
              onChange={(e) => void saveEmpleador(parseEmployerSelect(e.target.value))}
              className={CAMPO}
            >
              <option value="unset">{et.employerUnset}</option>
              <option value="yes">{et.employerYes}</option>
              <option value="no">{et.employerNo}</option>
            </select>
            {empleadorSaving && <p role="status" className="mt-1.5 text-md text-n-700">{et.employerSaving}</p>}
            {empleadorError && <p role="alert" className="mt-1.5 text-md text-danger">{empleadorError}</p>}
          </section>
        </div>

        <CifrasLaboralesPanel personas={items.map((i) => i.empleado)} empleador114_1={empleador114_1} />
      </div>

      {error !== null && (
        <p role="alert" className="mt-8 text-md text-danger">
          {es ? 'No pudimos actualizar la lista. Vuelva a abrir la página.' : 'We could not refresh the list. Open the page again.'}
        </p>
      )}
      <p className="mt-10 max-w-3xl text-sm text-n-700">
        {textosNorma(language).disclaimer.replace('{anio}', String(anio))}
      </p>
    </PymeSubpageShell>
  );
}
