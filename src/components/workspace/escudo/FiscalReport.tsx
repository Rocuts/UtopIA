'use client';

/**
 * Resultado del Análisis fiscal, módulo por módulo. Sólo presenta lo que entrega
 * el servidor: un dato `null` es N/D con su motivo, nunca cero.
 */

import Link from 'next/link';

import { Button } from '@/components/ui/Button';
import { DownloadSimpleIcon } from '@/components/ui/icons';
import type {
  CcvModuleResult,
  ConciliacionModuleResult,
  DefensaDianModuleResult,
  DevolucionesModuleResult,
  DianRequirementKind,
  FiscalAgentReport,
  PlaneacionModuleResult,
  RiskScoreModuleResult,
  SupervivenciaModuleResult,
} from '@/lib/agents/financial/escudo-survival/fiscal-agent';
import type { Dictionary } from '@/lib/i18n/dictionaries';
import { cn } from '@/lib/utils';
import { DIAN_ACT_LABEL } from './dian-acts';
import {
  cop,
  Expandable,
  Facts,
  LINK,
  List,
  longDate,
  MarkdownReport,
  nd,
  Notice,
  pct,
  Prose,
  ReportSection,
  STACKED,
  SubHeading,
  Warnings,
  type Lang,
} from './report-ui';
import { RiskReading } from './RiskReading';

type FiscalT = Dictionary['elite']['areas']['escudo']['fiscalAgent'];
type CardsT = FiscalT['cards'];

/** Conclusión, aviso de módulos o comprobaciones con falla y texto completo. */
export function SynthesisSection({ report, t, language }: { report: FiscalAgentReport; t: FiscalT; language: Lang }) {
  const { synthesis, metadata, validation } = report;
  const failedChecks = (validation?.checks ?? []).filter((c) => !c.passed);
  const failedModules = (metadata?.modulesFailed ?? []).map((m) => (t.stages as Record<string, string>)[m] ?? m);
  return (
    <ReportSection id="conclusiones" title={t.synthesis.title}>
      {(metadata?.partial || failedModules.length > 0) && (
        <Notice role="status" title={t.synthesis.partial}>
          {failedModules.length > 0 && <List items={failedModules} />}
        </Notice>
      )}
      {failedChecks.length > 0 && (
        <Notice role="status" title={t.synthesis.checks}>
          <List items={failedChecks.map((c) => [c.detail ?? c.name, c.norma && `(${c.norma})`].filter(Boolean).join(' '))} />
        </Notice>
      )}
      {synthesis.topRecommendations.length > 0 && (
        <div className="relative overflow-x-auto">
          <table className={cn('tabla sm:min-w-[34rem]', STACKED)}>
            <thead>
              <tr>
                <th scope="col">{t.synthesis.recommendation}</th>
                <th scope="col">{t.synthesis.norm}</th>
                <th scope="col" className="cifra">{t.synthesis.impact}</th>
              </tr>
            </thead>
            <tbody>
              {synthesis.topRecommendations.map((r) => (
                <tr key={r.orden}>
                  <th scope="row" className="max-sm:font-semibold!">{r.titulo}</th>
                  <td data-label={t.synthesis.norm} className="text-n-700">{r.norma}</td>
                  <td data-label={t.synthesis.impact} className="cifra">{cop(r.impactoEstimado, language)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {synthesis.cierre && <Prose>{synthesis.cierre}</Prose>}
      {synthesis.markdown && (
        <Expandable label={t.synthesis.fullText}>
          <MarkdownReport markdown={synthesis.markdown} />
        </Expandable>
      )}
    </ReportSection>
  );
}

const EFICIENCIA = {
  alta: { es: 'Alta', en: 'High', ink: 'text-success' },
  media: { es: 'Media', en: 'Medium', ink: 'text-warning' },
  baja: { es: 'Baja', en: 'Low', ink: 'text-danger' },
} as const;

export function CcvSection({ data, t, language }: { data: CcvModuleResult; t: CardsT['ccv']; language: Lang }) {
  const d = data.data;
  const es = language === 'es';
  const account = es ? 'Cta.' : 'Acct.';
  // F09 es una razón contable, no la TTD del Art. 240 par. 6 E.T.: no se compara con el 15 %.
  const rows: [code: string, label: string, norma: string, value: string][] = [
    ['F01', t.f01, 'Art. 26 E.T.', cop(d.f01, language)],
    ['F02', t.f02, 'Art. 240 E.T.', cop(d.f02, language)],
    ['F03', t.f03, `${account} 135505, 135515`, cop(d.f03, language)],
    ['F04', t.f04, es ? 'Estimación contable' : 'Accounting estimate', cop(d.f04, language)],
    ['F05', t.f05, `${account} 2408`, cop(d.f05, language)],
    ['F06', t.f06, `${account} 2365`, cop(d.f06, language)],
    ['F07', t.f07, `${account} 2368`, cop(d.f07, language)],
    ['F08', t.f08, `${account} 24`, cop(d.f08, language)],
    ['F09', t.f09, es ? 'Razón contable (impuesto/UAI)' : 'Accounting ratio (tax/PBT)', pct(d.f09Pct, language)],
    ['F10', t.f10, 'Art. 240 E.T.', pct(d.f10Pct, language)],
  ];
  const eficiencia = d.eficienciaFiscal ? EFICIENCIA[d.eficienciaFiscal] : null;

  return (
    <ReportSection id="variables-fiscales" title={t.title} norma="Art. 240 E.T.">
      <table className="tabla">
        <caption className="sr-only">{t.tableLabel}</caption>
        <thead>
          <tr>
            <th scope="col" className="hidden w-14 sm:table-cell">{t.colCode}</th>
            <th scope="col">{t.colConcepto}</th>
            <th scope="col" className="hidden md:table-cell">{t.colNorma}</th>
            <th scope="col" className="cifra">{t.colValor}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([code, label, norma, value]) => (
            <tr key={code}>
              <td className="hidden text-n-700 sm:table-cell">{code}</td>
              <th scope="row">{label}</th>
              <td className="hidden text-n-700 md:table-cell">{norma}</td>
              <td className="cifra font-semibold text-n-1000">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="text-sm leading-body text-n-1000">
        <p>
          {t.eficiencia}{' '}
          <span data-testid="eficiencia-fiscal" className={cn('font-semibold', eficiencia?.ink ?? 'text-n-800')}>
            {eficiencia ? eficiencia[language] : nd(language)}
          </span>
        </p>
        {!eficiencia && (
          <p className="text-n-800">
            {es
              ? 'No determinable: el impuesto de referencia (F02) no es positivo o la cobertura (F10) no es válida.'
              : 'Not determinable: the reference tax (F02) is not positive or the coverage (F10) is not valid.'}
          </p>
        )}
      </div>
      {d.alertaTasaMinima && (
        <Notice title={t.alertaTasaMinima}>
          <p>
            {es
              ? 'TTD no determinable: faltan impuesto depurado, utilidad depurada y verificación de aplicabilidad. F09 no determina el impuesto adicional.'
              : 'TTD unavailable: adjusted tax, adjusted profit and applicability must be verified. F09 does not determine additional tax.'}
          </p>
        </Notice>
      )}
      <Warnings items={data.warnings} language={language} />
    </ReportSection>
  );
}

export function RiskSection({ data, t, language }: { data: RiskScoreModuleResult; t: CardsT['riskScore']; language: Lang }) {
  const publicable = data.data.publicable !== false;
  return (
    <ReportSection id="riesgo-dian" title={t.title} norma="Art. 240 E.T.">
      <RiskReading risk={data.data} language={language} />
      <Prose>{data.data.interpretacion}</Prose>
      {publicable && data.data.score > 60 && (
        <Notice>
          <p>
            {t.survivalBanner}{' '}
            <Link href="/workspace/escudo/supervivencia" className={LINK}>
              {t.survivalCta}
            </Link>
          </p>
        </Notice>
      )}
      <Warnings items={data.warnings} language={language} />
    </ReportSection>
  );
}

const TIPO_AJUSTE: Record<ConciliacionModuleResult['data']['lineas'][number]['tipo'], { es: string; en: string }> = {
  adicion: { es: 'Adición', en: 'Addition' },
  deduccion: { es: 'Deducción', en: 'Deduction' },
  renta_exenta: { es: 'Renta exenta', en: 'Exempt income' },
  incrgno: { es: 'Ingreso no constitutivo de renta', en: 'Non-taxable income' },
  descuento: { es: 'Descuento', en: 'Tax credit' },
  retencion: { es: 'Retención', en: 'Withholding' },
  anticipo: { es: 'Anticipo', en: 'Prepayment' },
};

export function ConciliacionSection({
  data,
  t,
  language,
}: {
  data: ConciliacionModuleResult;
  t: CardsT['conciliacion'];
  language: Lang;
}) {
  const d = data.data;
  const saldo = BigInt(d.saldoFinal);
  const row = (label: string, value: string | null, norma: string, className?: string) => (
    <tr key={label + norma + value} className={className}>
      <th scope="row">
        {label}
        <span className="block text-n-700 sm:hidden">{norma}</span>
      </th>
      <td className="text-n-700 max-sm:hidden">{norma}</td>
      <td className="cifra">{value}</td>
    </tr>
  );
  return (
    <ReportSection id="conciliacion" title={t.title} norma={language === 'es' ? 'Arts. 26 y 647 E.T.' : 'Arts. 26 and 647 E.T.'}>
      <Notice role="status">
        <p>{t.draftBanner}</p>
      </Notice>
      <div className="relative overflow-x-auto">
        <table className="tabla sm:min-w-[34rem]">
          <caption className="sr-only">{t.tableLabel}</caption>
          <thead>
            <tr>
              <th scope="col">{t.colConcepto}</th>
              <th scope="col" className="max-sm:hidden">{t.colNorma}</th>
              <th scope="col" className="cifra">{t.colMonto}</th>
            </tr>
          </thead>
          <tbody>
            {row(t.uai, cop(d.uaiContable, language), 'Art. 26 E.T.')}
            {d.lineas.map((l, i) => (
              <tr key={i}>
                <th scope="row">
                  {l.concepto}
                  <span className="block text-n-700">{TIPO_AJUSTE[l.tipo]?.[language] ?? l.tipo}</span>
                  <span className="block text-n-700 sm:hidden">{l.norma}</span>
                </th>
                <td className="text-n-700 max-sm:hidden">{l.norma}</td>
                <td className="cifra">{cop(l.monto, language)}</td>
              </tr>
            ))}
            {row(t.rentaLiquida, cop(d.rentaLiquidaGravable, language), 'Art. 26 E.T.', 'total')}
            {row(t.tarifa.replace('{n}', pct(d.tarifaPct, language)), cop(d.impuestoBruto, language), 'Art. 240 E.T.')}
            {row(t.descuentos, `(${cop(d.totalDescuentos, language)})`, 'Arts. 254-257 E.T.')}
            {row(t.impuestoNeto, cop(d.impuestoNeto, language), 'Art. 240 E.T.', 'total')}
            {row(t.retenciones, `(${cop(d.retencionesYAnticipos, language)})`, 'Arts. 365-367 E.T.')}
            {row(saldo < BigInt(0) ? t.saldoFavor : t.saldoPagar, cop(d.saldoFinal, language), 'Art. 850 E.T.', 'total')}
          </tbody>
        </table>
      </div>
      <Warnings items={data.warnings} language={language} />
    </ReportSection>
  );
}

const ESCENARIO = {
  conservador: { es: 'Conservador', en: 'Conservative' },
  base: { es: 'Base', en: 'Base' },
  agresivo: { es: 'Agresivo', en: 'Aggressive' },
} as const;
const RIESGO = {
  baja: { es: 'Bajo', en: 'Low' },
  media: { es: 'Medio', en: 'Medium' },
  alta: { es: 'Alto', en: 'High' },
} as const;

export function PlaneacionSection({
  data,
  t,
  language,
}: {
  data: PlaneacionModuleResult;
  t: CardsT['planeacion'];
  language: Lang;
}) {
  const { escenarios, recomendacion, razonRecomendacion } = data.data;
  const names = ['conservador', 'base', 'agresivo'] as const;
  return (
    <ReportSection id="planeacion" title={t.title} norma="Arts. 254-260 E.T.">
      <div className="relative overflow-x-auto">
        <table className={cn('tabla sm:min-w-[44rem]', STACKED)}>
          <thead>
            <tr>
              <th scope="col">{t.escenario}</th>
              <th scope="col">{t.justificacion}</th>
              <th scope="col">{t.riesgo}</th>
              <th scope="col" className="cifra">{t.impuesto}</th>
              <th scope="col" className="cifra">{t.ahorro}</th>
            </tr>
          </thead>
          <tbody>
            {names.map((name) => {
              const e = escenarios[name];
              const recommended = recomendacion === name;
              return (
                <tr key={name} className={recommended ? 'activa' : undefined}>
                  <th scope="row" className="pl-2!">
                    <span className="font-semibold">{ESCENARIO[name][language]}</span>
                    {recommended && <span className="block text-n-800">{t.recomendado}</span>}
                  </th>
                  <td className="max-w-md max-sm:pl-2! text-n-800">
                    {e.justificacion}
                    {e.articulosAplicables.length > 0 && (
                      <span className="mt-1 block text-n-700">{e.articulosAplicables.join(', ')}</span>
                    )}
                  </td>
                  <td data-label={t.riesgo} className="max-sm:pl-2!">{RIESGO[e.riesgo][language]}</td>
                  <td data-label={t.impuesto} className="cifra max-sm:pl-2!">{cop(e.impuestoEscenario, language)}</td>
                  <td data-label={t.ahorro} className="cifra pr-2! max-sm:pl-2!">
                    <span className="font-semibold">{cop(e.ahorroEstimado, language)}</span>
                    {e.ahorroPct !== null && <span className="block text-n-700">{pct(e.ahorroPct, language)}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {razonRecomendacion && (
        <div>
          <SubHeading>{t.razonRecomendacion}</SubHeading>
          <Prose>{razonRecomendacion}</Prose>
        </div>
      )}
      <Warnings items={data.warnings} language={language} />
    </ReportSection>
  );
}

const NORMA_ACTO: Record<DianRequirementKind, { es: string; en: string }> = {
  requerimiento_ordinario: { es: 'Art. 686 E.T.', en: 'Art. 686 E.T.' },
  requerimiento_especial: { es: 'Art. 707 E.T.', en: 'Art. 707 E.T.' },
  emplazamiento_corregir: { es: 'Art. 685 E.T.', en: 'Art. 685 E.T.' },
  emplazamiento_no_declarar: { es: 'Art. 715 E.T.', en: 'Art. 715 E.T.' },
  pliego_cargos: { es: 'Traslado de cargos: 1 mes', en: 'Notice of charges: 1 month' },
  liquidacion_oficial_revision: { es: 'Art. 702 E.T.', en: 'Art. 702 E.T.' },
  desconocido: { es: '', en: '' },
};

function downloadLetter(text: string, language: Lang) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = language === 'es' ? 'carta_defensa_dian.txt' : 'dian_defense_letter.txt';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function DefensaDianSection({
  data,
  t,
  language,
}: {
  data: DefensaDianModuleResult;
  t: CardsT['defensaDian'];
  language: Lang;
}) {
  const d = data.data;
  const norma = NORMA_ACTO[d.tipoRequerimiento]?.[language];
  return (
    <ReportSection id="defensa-dian" title={t.title} norma="Art. 647 E.T.">
      <Facts
        rows={[
          {
            label: t.tipoLabel,
            value: [DIAN_ACT_LABEL[d.tipoRequerimiento]?.[language] ?? d.tipoRequerimiento, norma && `(${norma})`]
              .filter(Boolean)
              .join(' '),
            prose: true,
          },
          { label: t.plazoLabel, value: `${d.plazoRespuesta} (${d.normaPlazo})`, prose: true },
        ]}
      />
      <div>
        <SubHeading>{t.posicionLabel}</SubHeading>
        <Prose>{d.posicionJuridica}</Prose>
      </div>
      {d.reduccionesDisponibles.length > 0 && (
        <div className="space-y-1.5">
          <SubHeading>{t.reduccionesLabel}</SubHeading>
          <List items={d.reduccionesDisponibles} />
        </div>
      )}
      <Expandable label={t.previewLabel}>
        <p className="whitespace-pre-wrap text-sm leading-body text-n-1000">{d.cartaCompleta}</p>
      </Expandable>
      {d.cartaCompleta && (
        <Button
          variant="secondary"
          leftIcon={<DownloadSimpleIcon size={16} />}
          onClick={() => downloadLetter(d.cartaCompleta, language)}
        >
          {t.downloadLabel}
        </Button>
      )}
      <Warnings items={data.warnings} language={language} />
    </ReportSection>
  );
}

const VIABILIDAD: Record<DevolucionesModuleResult['data']['viabilidad'], { es: string; en: string }> = {
  alta: { es: 'Alta', en: 'High' },
  media: { es: 'Media', en: 'Medium' },
  baja: { es: 'Baja', en: 'Low' },
  no_aplica: { es: 'No aplica', en: 'Not applicable' },
  no_determinable: { es: 'No determinable', en: 'Not determinable' },
};

export function DevolucionesSection({
  data,
  t,
  language,
}: {
  data: DevolucionesModuleResult;
  t: CardsT['devoluciones'];
  language: Lang;
}) {
  const d = data.data;
  return (
    <ReportSection id="devoluciones" title={t.title} norma={language === 'es' ? 'Arts. 815, 850 y 854 E.T.' : 'Arts. 815, 850 and 854 E.T.'}>
      <Facts
        rows={[
          { label: t.saldoLabel, value: cop(d.saldoAFavor, language), strong: true, prose: true },
          { label: t.viabilidad, value: VIABILIDAD[d.viabilidad][language], prose: true },
          { label: t.plazoDian, value: d.plazoDian, prose: true },
          { label: t.conGarantia, value: d.plazoConGarantia, prose: true },
        ]}
      />
      {d.saldoAFavor === null && (
        <Notice>
          <p>
            {language === 'es'
              ? 'Requiere el saldo a favor liquidado en la declaración de renta (Formulario 110). F04 es una estimación contable, no un saldo a favor.'
              : 'Requires the credit balance assessed in the income tax return (Form 110). F04 is an accounting estimate, not a credit balance.'}
          </p>
        </Notice>
      )}
      {d.documentosRequeridos.length > 0 && (
        <div className="space-y-1.5">
          <SubHeading>{t.documentosLabel}</SubHeading>
          <List items={d.documentosRequeridos} />
        </div>
      )}
      {d.riesgosIdentificados.length > 0 && (
        <div className="space-y-1.5">
          <SubHeading>{t.riesgos}</SubHeading>
          <List items={d.riesgosIdentificados} />
        </div>
      )}
      <Warnings items={data.warnings} language={language} />
    </ReportSection>
  );
}

const DIVIDENDOS: Record<
  SupervivenciaModuleResult['data']['dividendos']['recomendacion'],
  { es: string; en: string }
> = {
  capitalizar: { es: 'Capitalizar (tributa como distribución)', en: 'Capitalize (taxed as distribution)' },
  distribuir: { es: 'Distribuir dividendos', en: 'Distribute dividends' },
  hibrido: { es: 'Distribuir una parte y capitalizar otra', en: 'Distribute part and capitalize part' },
};

/** Módulo 8: exposición, acciones y las cinco lecturas en una tabla. */
export function CajaContingenciasSection({
  data,
  t,
  language,
}: {
  data: SupervivenciaModuleResult;
  t: FiscalT['survival'];
  language: Lang;
}) {
  const d = data.data;
  const es = language === 'es';
  const rows = [
    {
      ...t.cards.tet,
      value: pct(d.tet.tetActual, language),
      detail: es
        ? 'Razón contable F09. TTD e impuesto adicional no determinables sin ID, UD y verificación de aplicabilidad.'
        : 'Accounting ratio F09. TTD and additional tax require adjusted tax, adjusted profit and verified applicability.',
    },
    {
      ...t.cards.retention,
      value: cop(d.escudoRetenciones.f03, language),
      detail: `${t.coverage}: ${pct(d.escudoRetenciones.ratioF10, language)}. ${d.escudoRetenciones.recomendacion}`,
    },
    { ...t.cards.antiDian, value: '', detail: d.antiDian.resumen },
    {
      ...t.cards.reserve,
      value: cop(d.reservaContingencia.sugerida, language),
      detail: es
        ? `${pct(d.reservaContingencia.pctUtilidad, language)} de la utilidad neta — mantenga en cuenta de alta liquidez.`
        : `${pct(d.reservaContingencia.pctUtilidad, language)} of net income — keep in high-liquidity account.`,
    },
    {
      ...t.cards.dividend,
      norma: d.dividendos.norma || t.cards.dividend.norma,
      value: '',
      detail: `${DIVIDENDOS[d.dividendos.recomendacion][language]}. ${
        es
          ? 'Capitalizar o distribuir: misma carga del socio (Art. 242 E.T.; Art. 36-3 derogado por Ley 2277/2022)'
          : 'Capitalize or distribute: same shareholder tax (Art. 242; Art. 36-3 repealed by Ley 2277/2022)'
      }`,
    },
  ];
  return (
    <ReportSection id="caja-contingencias" title={t.title}>
      <Prose>{t.reason}</Prose>
      <Facts
        rows={[
          { label: t.synthesis.exposicionLabel, value: cop(d.exposicionFiscalEstimada, language), strong: true },
          { label: t.synthesis.reduccionLabel, value: cop(d.exposicionMitigada, language), strong: true },
        ]}
      />
      {d.accionesInmediatas.length > 0 && (
        <div className="relative overflow-x-auto">
          <table className={cn('tabla sm:min-w-[40rem]', STACKED)}>
            <thead>
              <tr>
                <th scope="col">{t.synthesis.accionesLabel}</th>
                <th scope="col">{t.synthesis.norma}</th>
                <th scope="col">{t.synthesis.fecha}</th>
                <th scope="col" className="cifra">{t.synthesis.impacto}</th>
              </tr>
            </thead>
            <tbody>
              {d.accionesInmediatas.map((a) => (
                <tr key={a.prioridad}>
                  <th scope="row" className="max-sm:font-semibold!">{a.accion}</th>
                  <td data-label={t.synthesis.norma} className="text-n-700">{a.norma}</td>
                  <td data-label={t.synthesis.fecha}>{a.fechaLimite ? longDate(a.fechaLimite, language) : nd(language)}</td>
                  <td data-label={t.synthesis.impacto} className="cifra">{cop(a.impactoEstimado, language)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="relative overflow-x-auto">
        <table className={cn('tabla sm:min-w-[40rem]', STACKED)}>
          <thead>
            <tr>
              <th scope="col">{t.reading}</th>
              <th scope="col">{t.detail}</th>
              <th scope="col" className="cifra">{t.value}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.title}>
                <th scope="row" className="w-52">
                  <span className="font-semibold">{r.title}</span>
                  <span className="block text-n-700">{r.norma}</span>
                </th>
                <td className="text-n-800">{r.detail}</td>
                <td data-label={r.value ? t.value : undefined} className="cifra">
                  {r.value && (
                    <>
                      <span className="font-semibold">{r.value}</span>
                      <span className="block text-n-700">{r.metric}</span>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Warnings items={data.warnings} language={language} />
      {data.markdown && (
        <Expandable label={t.synthesis.cta}>
          <MarkdownReport markdown={data.markdown} />
        </Expandable>
      )}
    </ReportSection>
  );
}
