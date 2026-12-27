'use client';

/** ¿Debe tener revisor fiscal? Responde mientras se escribe, con la regla exacta de la ley. */
import { useState } from 'react';
import { controlClass, Field, TextLink } from '@/components/workspace/accounting/ui';
import { useLanguage } from '@/context/LanguageContext';
import { anioBogota } from '@/data/calendars/vigencia';
import { formatCopFromCents } from '@/lib/agents/financial/contracts/money';
import { parseCOPToCentavos } from '@/lib/format/cop';
import {
  determinarRevisorFiscal,
  topesRevisorFiscal,
  type FormaSocietaria,
  type TopesRevisorFiscal,
} from '@/lib/normativa/revisor-fiscal';
import { cn } from '@/lib/utils';

const FORMAS: ReadonlyArray<{ id: FormaSocietaria; es: string; en: string }> = [
  { id: 'sas', es: 'S.A.S.', en: 'S.A.S. (simplified stock company)' },
  { id: 'ltda', es: 'Limitada (Ltda.)', en: 'Limited liability (Ltda.)' },
  { id: 'acciones', es: 'Anónima (S.A.) o comandita por acciones', en: 'Corporation (S.A.) or partnership limited by shares' },
  { id: 'sucursal', es: 'Sucursal de sociedad extranjera', en: 'Branch of a foreign company' },
  { id: 'otra', es: 'Otra sociedad comercial', en: 'Other commercial company' },
];

type Amount = { state: 'empty' | 'invalid' | 'ok'; cents: bigint | null };

function readAmount(text: string): Amount {
  if (!text.trim()) return { state: 'empty', cents: null };
  const cents = parseCOPToCentavos(text);
  return cents === null || cents.startsWith('-')
    ? { state: 'invalid', cents: null }
    : { state: 'ok', cents: BigInt(cents) };
}

export function StatutoryAuditorCheck({ year = anioBogota() }: { year?: number }) {
  const { language } = useLanguage();
  const es = language === 'es';
  const years = [year, year + 1].flatMap((y) => topesRevisorFiscal(y) ?? []);
  const [chosen, setChosen] = useState(year);
  const [kind, setKind] = useState<FormaSocietaria | ''>('');
  const [assets, setAssets] = useState('');
  const [income, setIncome] = useState('');

  const limits = years.find((y) => y.anio === chosen) ?? years[0];
  if (!limits) {
    return (
      <p role="status" className="mt-8 max-w-2xl text-md text-n-900">
        {es
          ? `Aún no está cargado el salario mínimo con que se miden los topes de ${year}.`
          : `The minimum wage used for the ${year} thresholds is not loaded yet.`}
      </p>
    );
  }

  const a = readAmount(assets);
  const i = readAmount(income);
  const always = kind === 'acciones' || kind === 'sucursal';
  const invalid = es ? 'Escriba un valor en pesos, por ejemplo 1.250.000.000' : 'Enter an amount in pesos, e.g. 1.250.000.000';

  const money = (id: string, label: string, value: string, set: (v: string) => void, read: Amount) => (
    <Field label={label} htmlFor={id} hint={read.state === 'invalid' ? invalid : undefined}>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={value}
        aria-invalid={read.state === 'invalid'}
        onChange={(e) => set(e.target.value)}
        className={cn(controlClass, 'text-right tabular-nums', read.state === 'invalid' && 'border-danger')}
      />
    </Field>
  );

  return (
    <div className="mt-8 max-w-3xl">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={es ? 'Tipo de sociedad' : 'Type of company'} htmlFor="rf-kind">
          <select
            id="rf-kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as FormaSocietaria | '')}
            className={controlClass}
          >
            <option value="">{es ? 'Elija una' : 'Choose one'}</option>
            {FORMAS.map((f) => (
              <option key={f.id} value={f.id}>
                {es ? f.es : f.en}
              </option>
            ))}
          </select>
        </Field>
        <Field label={es ? 'Año de la obligación' : 'Year of the obligation'} htmlFor="rf-year">
          <select
            id="rf-year"
            value={limits.anio}
            onChange={(e) => setChosen(Number(e.target.value))}
            className={controlClass}
          >
            {years.map((y) => (
              <option key={y.anio} value={y.anio}>
                {y.anio}
              </option>
            ))}
          </select>
        </Field>
        {!always && (
          <>
            {money(
              'rf-assets',
              es ? `Activos brutos al 31 de diciembre de ${limits.anioCifras}` : `Gross assets at 31 December ${limits.anioCifras}`,
              assets,
              setAssets,
              a,
            )}
            {money(
              'rf-income',
              es ? `Ingresos brutos de ${limits.anioCifras}` : `Gross income for ${limits.anioCifras}`,
              income,
              setIncome,
              i,
            )}
          </>
        )}
      </div>
      <div aria-live="polite">
        {kind && a.state !== 'invalid' && i.state !== 'invalid' && (
          <AuditorResult kind={kind} assets={always ? null : a.cents} income={always ? null : i.cents} limits={limits} es={es} />
        )}
      </div>
    </div>
  );
}

export function AuditorResult({
  kind,
  assets,
  income,
  limits,
  es,
}: {
  kind: FormaSocietaria;
  assets: bigint | null;
  income: bigint | null;
  limits: TopesRevisorFiscal;
  es: boolean;
}) {
  const r = determinarRevisorFiscal(kind, { activosCents: assets, ingresosCents: income }, limits);
  const legal = 'Ley 43 de 1990, art. 13, par. 2';

  if (r.obligada === null) {
    const missing = r.falta.map((f) => (f === 'activos' ? (es ? 'los activos' : 'the assets') : es ? 'los ingresos' : 'the income'));
    return (
      <p className="mt-6 border-t border-n-900 pt-4 text-md text-n-900">
        {es ? `Escriba ${missing.join(' y ')} para saberlo.` : `Enter ${missing.join(' and ')} to find out.`}
      </p>
    );
  }

  const byKind = r.obligada && r.motivos.includes('forma');
  const rows = [
    { key: 'activos' as const, label: es ? 'Activos brutos' : 'Gross assets', value: assets, limit: limits.activosCents },
    { key: 'ingresos' as const, label: es ? 'Ingresos brutos' : 'Gross income', value: income, limit: limits.ingresosCents },
  ];

  return (
    <div className="mt-6 border-t border-n-900 pt-4">
      <p className="font-heading text-xl font-semibold text-n-1000">
        {r.obligada
          ? es
            ? `Debe tener revisor fiscal en ${limits.anio}`
            : `A statutory auditor is required in ${limits.anio}`
          : es
            ? `No está obligada por su tamaño en ${limits.anio}`
            : `Not required by size in ${limits.anio}`}
      </p>
      {byKind ? (
        <p className="mt-2 text-md leading-body text-n-900">
          {es
            ? 'Este tipo de sociedad siempre debe tenerlo, sin importar su tamaño (Código de Comercio, art. 203).'
            : 'This type of company always needs one, whatever its size (Commercial Code, art. 203).'}
        </p>
      ) : (
        <>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="border-b border-n-300 text-left text-n-700">
                <th scope="col" className="py-2 font-medium">
                  <span className="sr-only">{es ? 'Concepto' : 'Item'}</span>
                </th>
                <th scope="col" className="py-2 text-right font-medium">{es ? 'Su empresa' : 'Your company'}</th>
                <th scope="col" className="py-2 text-right font-medium">{es ? 'Tope' : 'Threshold'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const over = r.obligada && r.motivos.includes(row.key);
                return (
                  <tr key={row.key} className={cn('border-b border-n-200', over && 'font-semibold')}>
                    <th scope="row" className={cn('py-2 text-left text-n-900', over ? 'font-semibold' : 'font-normal')}>
                      {row.label}
                      {over && <span className="font-normal text-n-700">{es ? ' · llega al tope' : ' · at or above'}</span>}
                    </th>
                    <td className="py-2 text-right tabular-nums text-n-1000">
                      {row.value === null ? (es ? 'Sin dato' : 'Not given') : formatCopFromCents(row.value)}
                    </td>
                    <td className="py-2 text-right tabular-nums text-n-1000">{formatCopFromCents(row.limit)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 text-sm leading-body text-n-700">
            {es
              ? `Basta con llegar a uno de los dos topes: 5.000 y 3.000 salarios mínimos de ${limits.anioCifras} (${legal}; ${limits.norma}).`
              : `Reaching either threshold is enough: 5,000 and 3,000 minimum wages of ${limits.anioCifras} (${legal}; ${limits.norma}).`}
          </p>
        </>
      )}
      {!r.obligada && (
        <p className="mt-2 text-sm leading-body text-n-700">
          {es
            ? 'También puede exigirlo una ley especial de su actividad, los estatutos o, si no todos los socios administran, los excluidos que sumen al menos el 20 % del capital (Código de Comercio, art. 203).'
            : 'It may also be required by a special law for your activity, by the bylaws or, when not all partners manage, by excluded partners holding at least 20% of the capital (Commercial Code, art. 203).'}
        </p>
      )}
      {r.obligada && (
        <p className="mt-3 text-sm text-n-900">
          {es ? 'Para preparar el borrador del dictamen, vaya a ' : 'To prepare a draft opinion, go to '}
          <TextLink href="/workspace/verdad/dictamenes">{es ? 'Dictámenes' : 'Audit opinions'}</TextLink>.
        </p>
      )}
    </div>
  );
}
