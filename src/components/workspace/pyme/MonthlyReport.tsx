'use client';

/**
 * Informe de un mes: POST /api/pyme/reports/monthly devuelve los totales, las
 * categorías, las alertas y un texto en markdown; se puede bajar en PDF.
 */
import { useId, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { fechaBogota } from '@/data/calendars/vigencia';
import { formatPymeMargin, generateMonthlyReportPDF } from '@/lib/pyme/reportPDF';
import { MARKDOWN_SANITIZE_SCHEMA } from '@/lib/security/markdown-sanitize-schema';
import { CAMPO, ETIQUETA, mayuscula, moneda, nombreMes } from './ui';
import type { MonthlyAlert, MonthlyCategoryBreakdown, MonthlyReportPayload } from './types';

const ESTADO_ALERTA: Record<MonthlyAlert['severity'], 'info' | 'warning' | 'danger'> = {
  info: 'info',
  warning: 'warning',
  critical: 'danger',
};

export function MonthlyReport({ bookId, currency }: { bookId: string; currency: string }) {
  const { t, language } = useLanguage();
  const tt = t.pyme.report;
  const id = useId();
  const [hoyAnio, hoyMes] = fechaBogota().split('-').map(Number);
  const [year, setYear] = useState(hoyAnio);
  const [month, setMonth] = useState(hoyMes);
  const [generating, setGenerating] = useState(false);
  const [payload, setPayload] = useState<MonthlyReportPayload | null>(null);
  const [failed, setFailed] = useState(false);

  const generar = async () => {
    if (generating) return;
    setGenerating(true);
    setFailed(false);
    try {
      const res = await fetch('/api/pyme/reports/monthly', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId, year, month, language }),
      });
      const json = (await res.json()) as { ok: boolean; report?: { data: MonthlyReportPayload } };
      if (!res.ok || !json.ok || !json.report) throw new Error('generate_failed');
      setPayload(json.report.data);
    } catch {
      setPayload(null);
      setFailed(true);
    } finally {
      setGenerating(false);
    }
  };

  const descargarPDF = () => {
    if (!payload) return;
    const nombre = nombreMes(payload.year, payload.month, language).replace(/\s/g, '_');
    generateMonthlyReportPDF(payload, { language }).save(`informe_${nombre}.pdf`);
  };

  return (
    <div>
      <p className="max-w-2xl text-lg text-n-700">{tt.subtitle}</p>
      <div className="mt-5 grid grid-cols-2 items-end gap-4 sm:flex">
        <div className="sm:w-48">
          <label htmlFor={`${id}-mes`} className={ETIQUETA}>{tt.select_month}</label>
          <select
            id={`${id}-mes`}
            value={month}
            disabled={generating}
            onChange={(e) => setMonth(Number(e.target.value))}
            className={CAMPO}
          >
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={i + 1}>{mayuscula(nombreMes(2024, i + 1, language, false))}</option>
            ))}
          </select>
        </div>
        <div className="sm:w-32">
          <label htmlFor={`${id}-anio`} className={ETIQUETA}>{tt.select_year}</label>
          <select
            id={`${id}-anio`}
            value={year}
            disabled={generating}
            onChange={(e) => setYear(Number(e.target.value))}
            className={CAMPO}
          >
            {Array.from({ length: 6 }, (_, i) => hoyAnio - 4 + i).map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </div>
        <Button
          variant="secondary"
          size="lg"
          className="col-span-2"
          loading={generating}
          onClick={() => void generar()}
        >
          {tt.generate}
        </Button>
      </div>
      {failed && <p role="alert" className="mt-5 max-w-xl text-md text-danger">{tt.error}</p>}

      {payload && (
        <article className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-xl text-n-1000">
              {mayuscula(nombreMes(payload.year, payload.month, language))}
            </h2>
            <Button variant="secondary" onClick={descargarPDF}>{tt.export_pdf}</Button>
          </div>
          <Informe payload={payload} currency={currency} />
        </article>
      )}
    </div>
  );
}

function Informe({ payload, currency }: { payload: MonthlyReportPayload; currency: string }) {
  const { t, language } = useLanguage();
  const tt = t.pyme.report;
  const { totals, topIngresoCategories, topEgresoCategories, previous } = payload.summary;
  const cifra = (n: number) => moneda(n, currency, language);

  const filas = [
    [tt.kpi_ingresos, totals.ingresos, previous?.ingresos],
    [tt.kpi_egresos, totals.egresos, previous?.egresos],
    [tt.margin, totals.margen, previous?.margen],
  ] as const;

  return (
    <>
      <table className="tabla mt-3 max-w-2xl">
        <thead>
          <tr>
            <th scope="col"><span className="sr-only">{tt.item}</span></th>
            <th scope="col" className="cifra">{tt.this_month}</th>
            {previous && <th scope="col" className="cifra">{tt.previous}</th>}
          </tr>
        </thead>
        <tbody className="text-md">
          {filas.map(([rotulo, actual, antes]) => (
            <tr key={rotulo}>
              <th scope="row">{rotulo}</th>
              <td className="cifra font-semibold text-n-1000">{cifra(actual)}</td>
              {previous && <td className="cifra text-n-700">{cifra(antes ?? NaN)}</td>}
            </tr>
          ))}
          <tr>
            <th scope="row">{tt.margin_pct}</th>
            {/* Sin ingresos el margen % no existe: N/D, nunca «0,0 %». */}
            <td className="cifra font-semibold text-n-1000">{formatPymeMargin(totals, language).text}</td>
            {previous && <td />}
          </tr>
        </tbody>
      </table>

      {payload.alerts?.length > 0 && (
        <section className="mt-9 max-w-3xl">
          <h3 className="font-heading text-lg text-n-1000">{tt.alerts}</h3>
          <ul className="mt-2 divide-y divide-n-200 border-y border-n-200 text-md">
            {payload.alerts.map((a, i) => (
              <li key={i} className="flex items-start gap-3 py-3 text-n-1000">
                <Badge variant="status" status={ESTADO_ALERTA[a.severity]} className="mt-0.5 shrink-0">
                  {tt.severity[a.severity]}
                </Badge>
                {a.message}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-9 grid gap-x-12 gap-y-9 md:grid-cols-2">
        <Categorias titulo={tt.top_ingresos} items={topIngresoCategories} cifra={cifra} />
        <Categorias titulo={tt.top_egresos} items={topEgresoCategories} cifra={cifra} />
      </div>

      {payload.narrative && (
        <section className="mt-9 max-w-3xl">
          <h3 className="font-heading text-lg text-n-1000">{tt.narrative}</h3>
          <div className="prose prose-workspace mt-2 max-w-none">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[[rehypeSanitize, MARKDOWN_SANITIZE_SCHEMA]]}
            >
              {payload.narrative}
            </ReactMarkdown>
          </div>
        </section>
      )}
    </>
  );
}

function Categorias({
  titulo,
  items,
  cifra,
}: {
  titulo: string;
  items: MonthlyCategoryBreakdown[];
  cifra: (n: number) => string;
}) {
  const { t } = useLanguage();
  return (
    <section>
      <h3 className="font-heading text-lg text-n-1000">{titulo}</h3>
      {items.length === 0 ? (
        <p className="mt-2 text-md text-n-700">{t.pyme.report.no_data}</p>
      ) : (
        <table className="tabla mt-1">
          <tbody className="text-md">
            {items.map((it) => (
              <tr key={it.category}>
                <th scope="row">{it.category}</th>
                <td className="cifra">{cifra(it.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
