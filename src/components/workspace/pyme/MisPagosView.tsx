'use client';

/**
 * Lo que debo (/workspace/pyme/pagos): próximos vencimientos y comparación del
 * Régimen Simple con el ordinario.
 *
 * No hay registro de deudas ni de pagos, y la pantalla lo dice. La comparación
 * usa sólo datos que escribe la persona: sin ventas no calcula, y sin margen o
 * tarifa de ICA la cifra ordinaria es N/D con su motivo (tributario-calc-11).
 */
import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLanguage } from '@/context/LanguageContext';
import { anioBogota } from '@/data/calendars/vigencia';
import { useTaxCalculator } from '@/hooks/useTaxCalculator';
import { formatPesosInteger } from '@/lib/format/cop';
import type { TipoContribuyenteRenta } from '@/lib/tax/taxCalculator';
import { cn } from '@/lib/utils';
import { PymeSubpageShell } from '@/components/workspace/pyme/PymeSubpageShell';
import {
  faltantesOrdinario,
  parseIcaPorMilInput,
  parseMarginInput,
} from '@/components/workspace/pyme/regimen-display';
import {
  ANIO_REFERENCIA,
  VIGENCIA_COPY,
  conAnio,
  motivosND,
} from '@/components/workspace/pyme/vigencia-copy';
import { usePymeDeadlines } from '@/components/workspace/pyme/usePymeData';
import {
  Aviso,
  CAMPO,
  Cargando,
  ETIQUETA,
  LINK,
  TablaVencimientos,
  cop,
  localeDe,
} from '@/components/workspace/pyme/ui';

export function MisPagosView() {
  const { language } = useLanguage();
  const es = language === 'es';
  const { upcoming, loading } = usePymeDeadlines();

  return (
    <PymeSubpageShell>
      <SectionHeader
        titleAs="h1"
        title={es ? 'Lo que debo' : 'What I owe'}
        subtitle={
          es
            ? 'Aquí ve lo próximo que vence ante la DIAN. Todavía no llevamos sus deudas ni sus pagos, así que no le mostramos un total por pagar.'
            : 'See what is due next with the DIAN. We do not track your debts or payments yet, so we do not show a total to pay.'
        }
      />

      <section aria-labelledby="vence" className="mt-8 max-w-3xl">
        <h2 id="vence" className="font-heading text-xl text-n-1000">{es ? 'Lo próximo que vence' : 'Next due'}</h2>
        {loading ? (
          <Cargando filas={3} />
        ) : upcoming.length === 0 ? (
          <p className="mt-2 text-lg text-n-700">
            {es
              ? 'No pudimos cargar el calendario de la DIAN. Intente de nuevo en unos minutos.'
              : 'We could not load the DIAN calendar. Try again in a few minutes.'}
          </p>
        ) : (
          <>
            <TablaVencimientos filas={upcoming.slice(0, 3)} idioma={language} />
            <p className="mt-3 text-md text-n-700">
              {es
                ? 'El día exacto depende de su NIT; confírmelo en dian.gov.co. '
                : 'The exact day depends on your tax ID; confirm it at dian.gov.co. '}
              <Link href="/workspace/pyme/fechas" className={LINK}>
                {es ? 'Ver todas las fechas' : 'See all dates'}
              </Link>
            </p>
          </>
        )}
      </section>

      <ComparacionRegimen />
    </PymeSubpageShell>
  );
}

function ComparacionRegimen() {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const pt = t.pyme.pagos;
  const vt = VIGENCIA_COPY[language];
  const id = useId();
  // Año gravable en curso; las reglas de 2026 sólo se ven si la persona las pide.
  const anioActual = anioBogota();
  const [verReferencia, setVerReferencia] = useState(false);
  const anioGravable = verReferencia ? ANIO_REFERENCIA : anioActual;
  const esReferencia = anioGravable !== anioActual;
  const [monthly, setMonthly] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [tipo, setTipo] = useState<TipoContribuyenteRenta>('persona_natural');
  const [marginPct, setMarginPct] = useState('');
  const [icaPorMil, setIcaPorMil] = useState('');
  const margin = parseMarginInput(marginPct);
  const icaRate = parseIcaPorMilInput(icaPorMil);

  const annual = (monthly ?? 0) * 12;
  const {
    rst,
    ordinario,
    recommended,
    comparable,
    savings,
    semaforo,
    ordinarioDisponible,
    advertencias,
    estado,
    motivo,
    avisos,
  } = useTaxCalculator(annual, {
    group: 'tiendas',
    margin,
    icaRate,
    tipoContribuyente: tipo,
    anioGravable,
  });
  const esND = estado === 'nd';
  const faltantes = faltantesOrdinario({ margin, icaRate }, pt);
  // `recommended` es null cuando falta un dato de la persona. Optar por el SIMPLE
  // es IRREVOCABLE en el año gravable (Art. 909 E.T.): ahí no se señala ganador.
  const rstWin = recommended === 'RST';

  // Precarga las ventas del último cálculo guardado.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/pyme/tax-calculations');
        const json = (await res.json()) as {
          ok: boolean;
          latest?: { annualSalesCop: string; createdAt: string } | null;
        };
        if (cancelled || !json.ok || !json.latest) return;
        const annualSaved = Number(json.latest.annualSalesCop);
        if (Number.isFinite(annualSaved) && annualSaved > 0) {
          setMonthly((v) => v ?? Math.round(annualSaved / 12));
          setSavedAt(json.latest.createdAt);
        }
      } catch {
        // Sin historial: la persona escribe sus ventas.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const saveCalculation = async () => {
    // El historial no guarda el año gravable: sólo entra el del año en curso.
    if (!comparable || esReferencia || !semaforo) return;
    setSaving(true);
    setSaveError(false);
    try {
      const res = await fetch('/api/pyme/tax-calculations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          annualSalesCop: annual,
          rstGroup: 'tiendas',
          rstCop: rst,
          ordinarioCop: ordinario,
          recommended,
          savingsCop: savings,
          semaforoLevel: semaforo.level,
        }),
      });
      const json = (await res.json()) as { ok: boolean; saved?: { createdAt: string } };
      if (!res.ok || !json.ok || !json.saved) throw new Error('save_failed');
      setSavedAt(json.saved.createdAt);
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  };

  const regimenes = [
    {
      nombre: es ? 'Régimen Simple' : 'Simple Regime',
      valor: rst === null ? pt.notAvailable : cop(rst, language),
      nota: null,
      gana: comparable && rstWin,
    },
    {
      nombre: es ? 'Régimen ordinario' : 'Ordinary regime',
      valor: ordinarioDisponible && ordinario !== null ? cop(ordinario, language) : pt.notAvailable,
      nota: ordinarioDisponible
        ? tipo === 'persona_juridica'
          ? pt.baseLegalPJ
          : pt.baseLegalPN
        : pt.ordinarioND.replace('{faltantes}', faltantes ?? ''),
      gana: comparable && !rstWin,
    },
  ];

  return (
    <section aria-labelledby="regimen" className="mt-14 border-t border-n-200 pt-9">
      <h2 id="regimen" className="font-heading text-xl text-n-1000">
        {es ? '¿Le conviene el Régimen Simple?' : 'Is the Simple Regime better for you?'}
      </h2>
      <p className="mt-1 max-w-2xl text-md text-n-700">
        {es
          ? 'Compare cuánto pagaría al año en cada régimen, con las tarifas de tiendas. Es un estimado: no reemplaza la liquidación oficial de la DIAN.'
          : 'Compare what you would pay per year under each regime, using the rates for shops. It is an estimate: it does not replace the official DIAN assessment.'}
      </p>

      {esND && (
        <Aviso
          rol="status"
          className="mt-5"
          accion={
            <Button variant="secondary" onClick={() => setVerReferencia(true)}>
              {conAnio(vt.verReferencia, ANIO_REFERENCIA)}
            </Button>
          }
        >
          <p className="font-semibold">{conAnio(vt.ndTitulo, anioGravable)}</p>
          <p>{conAnio(vt.ndCuerpo, anioGravable)}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {motivosND({ motivo, avisos }, language).map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Aviso>
      )}
      {esReferencia && (
        <Aviso
          rol="status"
          className="mt-5"
          accion={
            <Button variant="secondary" onClick={() => setVerReferencia(false)}>
              {conAnio(vt.volver, anioActual)}
            </Button>
          }
        >
          {conAnio(vt.rotulo, anioGravable, anioActual)}
        </Aviso>
      )}

      {!esND && (
        <div className="mt-7 grid gap-x-14 gap-y-10 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <div className="space-y-5">
            <div>
              <label htmlFor={`${id}-ventas`} className={ETIQUETA}>
                {es ? 'Sus ventas al mes' : 'Your monthly sales'}
              </label>
              <input
                id={`${id}-ventas`}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={monthly === null ? '' : formatPesosInteger(monthly)}
                onChange={(e) => {
                  const digitos = e.target.value.replace(/\D/g, '').slice(0, 11);
                  setMonthly(digitos ? Number(digitos) : null);
                }}
                className={cn(CAMPO, 'tabular-nums')}
              />
              {monthly !== null && (
                <p className="mt-1.5 text-md text-n-700">
                  {es ? 'Al año' : 'Per year'}: {cop(annual, language)}
                </p>
              )}
            </div>
            <div>
              <label htmlFor={`${id}-tipo`} className={ETIQUETA}>{pt.tipoContribuyente}</label>
              <select
                id={`${id}-tipo`}
                value={tipo}
                onChange={(e) => setTipo(e.target.value as TipoContribuyenteRenta)}
                className={CAMPO}
              >
                <option value="persona_natural">{pt.personaNatural}</option>
                <option value="persona_juridica">{pt.personaJuridica}</option>
              </select>
            </div>
            <div>
              <label htmlFor={`${id}-margen`} className={ETIQUETA}>{pt.margen}</label>
              <input
                id={`${id}-margen`}
                inputMode="decimal"
                value={marginPct}
                placeholder={pt.margenPlaceholder}
                onChange={(e) => setMarginPct(e.target.value)}
                aria-invalid={marginPct.trim() !== '' && margin === undefined}
                aria-describedby={`${id}-ayuda`}
                className={CAMPO}
              />
            </div>
            <div>
              <label htmlFor={`${id}-ica`} className={ETIQUETA}>{pt.ica}</label>
              <input
                id={`${id}-ica`}
                inputMode="decimal"
                value={icaPorMil}
                placeholder={pt.icaPlaceholder}
                onChange={(e) => setIcaPorMil(e.target.value)}
                aria-invalid={icaPorMil.trim() !== '' && icaRate === undefined}
                aria-describedby={`${id}-ayuda`}
                className={CAMPO}
              />
            </div>
            <p id={`${id}-ayuda`} className="text-sm text-n-700">{pt.inputsHelp}</p>
          </div>

          {monthly === null || monthly === 0 ? (
            <p className="text-lg text-n-700">
              {es ? 'Escriba sus ventas al mes para ver la comparación.' : 'Enter your monthly sales to see the comparison.'}
            </p>
          ) : (
            <div>
              <table className="tabla">
                <thead>
                  <tr>
                    <th scope="col">{es ? 'Régimen' : 'Regime'}</th>
                    <th scope="col" className="cifra">
                      {es ? 'Impuesto estimado al año' : 'Estimated tax per year'}
                    </th>
                  </tr>
                </thead>
                <tbody className="text-lg">
                  {regimenes.map((r) => (
                    <tr key={r.nombre}>
                      <th scope="row">
                        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          {r.nombre}
                          {r.gana && (
                            <Badge variant="status" status="success">{es ? 'Paga menos' : 'You pay less'}</Badge>
                          )}
                        </span>
                        {r.nota && <span className="mt-0.5 block text-sm text-n-700">{r.nota}</span>}
                      </th>
                      <td className="cifra font-semibold text-n-1000">{r.valor}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {comparable ? (
                <p className="mt-4 text-lg text-n-1000">
                  {es
                    ? `En el Régimen ${rstWin ? 'Simple' : 'ordinario'} pagaría ${cop(savings, language)} menos al año.`
                    : `Under the ${rstWin ? 'Simple' : 'ordinary'} regime you would pay ${cop(savings, language)} less per year.`}
                </p>
              ) : (
                <div className="mt-4 text-md text-n-1000">
                  <p className="font-semibold">{pt.noRecomendacion}</p>
                  <p className="mt-0.5 text-n-700">
                    {faltantes
                      ? pt.noRecomendacionBody.replace('{faltantes}', faltantes)
                      : pt.noRecomendacionPension}
                  </p>
                </div>
              )}

              {semaforo && (
                <p className={cn('mt-5 text-md', semaforo.level === 'verde' ? 'text-n-700' : 'font-semibold text-danger')}>
                  {semaforo.message}{' '}
                  {es
                    ? `Tope de ${anioGravable}: ${cop(semaforo.tope, language)}.`
                    : `${anioGravable} cap: ${cop(semaforo.tope, language)}.`}
                </p>
              )}

              {advertencias.length > 0 && (
                <div className="mt-6">
                  <h3 className="text-md font-semibold text-n-1000">{pt.advertencias}</h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-n-700">
                    {advertencias.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-n-700">
                {esReferencia ? (
                  <span>{vt.noGuardar}</span>
                ) : (
                  <Button variant="secondary" size="lg" onClick={saveCalculation} disabled={saving || !comparable}>
                    {es ? 'Guardar comparación' : 'Save comparison'}
                  </Button>
                )}
                {!comparable && !esReferencia && <span>{pt.saveDisabled}</span>}
                {savedAt && (
                  <span role="status">
                    {es ? 'Última guardada: ' : 'Last saved: '}
                    {new Intl.DateTimeFormat(localeDe(language), {
                      day: 'numeric',
                      month: 'short',
                      hour: 'numeric',
                      minute: '2-digit',
                    }).format(new Date(savedAt))}
                  </span>
                )}
              </div>
              {saveError && (
                <p role="alert" className="mt-2 text-md text-danger">
                  {es
                    ? 'No se pudo guardar. Intente de nuevo en unos minutos.'
                    : 'It could not be saved. Try again in a few minutes.'}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
