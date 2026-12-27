'use client';

/**
 * Lectura de Caja y contingencias: tasa efectiva, retenciones, pagos en
 * efectivo, reserva y dividendos, una sección debajo de otra. Un dato `null` es
 * N/D con su motivo, nunca $0 ni una conclusión favorable.
 */

import type {
  AntiDianResult,
  ContingencyReserveResult,
  DividendOptimizerResult,
  DividendScenario,
  OptimizationSuggestion,
  RetentionAction,
  RetentionShieldResult,
  TetCalculatorResult,
} from '@/lib/agents/financial/escudo-survival/types';
import { formatCOP, formatPct } from '@/hooks/useEscudoSurvival';
import { cn } from '@/lib/utils';
import { Facts, nd, Prose, ReportSection, STACKED, Warnings, type Lang } from './report-ui';

interface SectionText {
  title: string;
  metric: string;
  norma: string;
}
interface SectionProps<T> {
  data: T;
  t: SectionText;
  language?: Lang;
}

/** Pesos o N/D. */
const money = (value: number | null | undefined, language: Lang) => (value == null ? nd(language) : formatCOP(value));

const FACTIBILIDAD: Record<OptimizationSuggestion['factibilidad'], { es: string; en: string }> = {
  alta: { es: 'Alta', en: 'High' },
  media: { es: 'Media', en: 'Medium' },
  baja: { es: 'Baja', en: 'Low' },
};

/**
 * Tasa efectiva CONTABLE (impuesto causado, clase 54 / UAI). La TTD (Art. 240
 * par. 6 E.T.) es ID/UD: sin esos datos es N/D, igual que la TET sin UAI positiva.
 */
export function TetSection({ data, t, language = 'es' }: SectionProps<TetCalculatorResult>) {
  const es = language === 'es';
  const { tet, ttd, nivelAlerta, sugerenciasOptimizacion } = data.data;
  const text =
    nivelAlerta === null
      ? es
        ? 'Tasa efectiva contable no medible: la utilidad antes de impuestos no es positiva.'
        : 'Accounting effective rate not measurable: pre-tax income is not positive.'
      : nivelAlerta === 'rojo'
        ? es
          ? 'La empresa tributa por encima del umbral óptimo. Se detectaron oportunidades de optimización.'
          : 'The company is over-taxed. Optimization opportunities detected.'
        : nivelAlerta === 'amarillo'
          ? es
            ? 'TET en zona de atención. Revisar gastos deducibles y descuentos tributarios disponibles.'
            : 'TET in attention zone. Review deductible expenses and available tax discounts.'
          : es
            ? 'Tasa efectiva dentro del rango óptimo para su perfil tributario.'
            : 'Effective rate within optimal range for your tax profile.';
  return (
    <ReportSection id="tasa-efectiva" title={t.title} norma={t.norma}>
      <Facts
        rows={[
          { label: t.metric, value: tet === null ? nd(language) : formatPct(tet), strong: true },
          {
            label: es
              ? 'TTD (Tasa de Tributación Depurada, Art. 240 par. 6)'
              : 'TTD (Adjusted Tax Rate, Art. 240 par. 6)',
            value: ttd === null ? nd(language) : formatPct(ttd),
          },
        ]}
      />
      <Prose>{text}</Prose>
      {sugerenciasOptimizacion.length > 0 && (
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">{es ? 'Optimización disponible' : 'Available optimization'}</th>
              <th scope="col" className="cifra">{es ? 'Factibilidad' : 'Feasibility'}</th>
            </tr>
          </thead>
          <tbody>
            {sugerenciasOptimizacion.map((s, i) => (
              <tr key={i}>
                <th scope="row">{s.norma}</th>
                <td className="cifra">{FACTIBILIDAD[s.factibilidad][language]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Warnings items={data.warnings} language={language} />
    </ReportSection>
  );
}

const DIFICULTAD: Record<RetentionAction['dificultad'], { es: string; en: string }> = {
  baja: { es: 'Fácil', en: 'Easy' },
  media: { es: 'Moderado', en: 'Moderate' },
  alta: { es: 'Complejo', en: 'Complex' },
};

const ACCION: Record<RetentionAction['tipo'], { es: string; en: string }> = {
  certif_no_retencion: { es: 'Certificado de no retención', en: 'Non-withholding certificate' },
  autorretenedor: { es: 'Solicitar autorretenedor', en: 'Apply for self-withholding' },
  compensacion: { es: 'Compensación', en: 'Compensation' },
  devolucion: { es: 'Devolución DIAN', en: 'DIAN refund' },
};

/** Sin declaración no hay saldo a favor: se muestra el crédito en libros y N/D. */
export function RetentionSection({ data, t, language = 'es' }: SectionProps<RetentionShieldResult>) {
  const es = language === 'es';
  const { saldoAFavorProyectado: saldo, retencionesAcumuladas, acciones } = data.data;
  const credit = formatCOP(retencionesAcumuladas);
  const text =
    saldo === null
      ? es
        ? `Crédito de renta en libros: ${credit}. El saldo a favor sólo se determina con la declaración de renta.`
        : `Income-tax credit in the books: ${credit}. The credit balance is only determined by the tax return.`
      : saldo > 0
        ? es
          ? 'La empresa tiene dinero atrapado en retenciones. Puede recuperarlo mediante las acciones listadas.'
          : 'The company has money trapped in withholdings. It can be recovered through the listed actions.'
        : es
          ? 'Sin saldo a favor proyectado. Retenciones dentro de la carga tributaria esperada.'
          : 'No projected balance in your favor. Withholdings within expected tax burden.';
  return (
    <ReportSection id="retenciones" title={t.title} norma={t.norma}>
      <Facts rows={[{ label: t.metric, value: money(saldo, language), strong: true }]} />
      <Prose>{text}</Prose>
      {acciones.length > 0 && (
        <div className="relative overflow-x-auto">
          <table className={cn('tabla sm:min-w-[32rem]', STACKED)}>
            <thead>
              <tr>
                <th scope="col">{es ? 'Acción disponible' : 'Available action'}</th>
                <th scope="col">{es ? 'Riesgo' : 'Risk'}</th>
                <th scope="col" className="cifra">{es ? 'Dificultad' : 'Difficulty'}</th>
              </tr>
            </thead>
            <tbody>
              {acciones.map((a, i) => (
                <tr key={i}>
                  <th scope="row">
                    <span className="font-semibold">{ACCION[a.tipo][language]}</span>
                    <span className="block text-n-700">{a.norma}</span>
                  </th>
                  <td data-label={es ? 'Riesgo' : 'Risk'} className="text-n-800">{a.riesgo}</td>
                  <td data-label={es ? 'Dificultad' : 'Difficulty'} className="cifra">{DIFICULTAD[a.dificultad][language]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Warnings items={data.warnings} language={language} />
    </ReportSection>
  );
}

/**
 * Bancarización (Art. 771-5 E.T.). El saldo de caja no es el flujo de pagos en
 * efectivo: sin ese flujo el mayor impuesto es N/D y no se afirma que no haya
 * inconsistencias.
 */
export function CashPaymentsSection({ data, t, language = 'es' }: SectionProps<AntiDianResult>) {
  const es = language === 'es';
  const {
    pagosNoDeduciblesIndividuales: violations,
    crucesExogenaSospechosos: crosses,
    mayorImpuestoEstimado,
    excesoNoDeducibleGeneral: exceso,
    pagosEfectivoTotal,
  } = data.data;
  const cashFlowUnavailable = pagosEfectivoTotal === null || exceso === null;

  const texts: string[] = [];
  if (violations.length > 0 || (exceso ?? 0) > 0) {
    texts.push(
      es
        ? 'Se detectaron pagos en efectivo no deducibles o exceso sobre el tope general. Corrija antes de la declaración.'
        : 'Non-deductible cash payments or general excess detected. Correct before filing.',
    );
  } else if (crosses.length > 0) {
    texts.push(
      es
        ? 'Existen cruces de información exógena que pueden generar requerimientos. Revise los soportes.'
        : 'Exogenous information crosses detected. Review supporting documents.',
    );
  } else if (!cashFlowUnavailable) {
    texts.push(
      es
        ? 'Sin inconsistencias detectadas en bancarización ni exógena.'
        : 'No inconsistencies detected in banking or exogenous information.',
    );
  }
  if (cashFlowUnavailable) {
    texts.push(
      es
        ? 'Bancarización no determinable (N/D): el balance no trae el flujo de pagos en efectivo del año; el saldo de caja no mide los pagos. Se requiere el detalle de pagos para evaluar el Art. 771-5 E.T.'
        : "Cash-payment limits not determinable (N/A): the trial balance does not include the year's cash-payment flow; the cash balance does not measure payments. Payment detail is required to evaluate Art. 771-5 E.T.",
    );
  }

  return (
    <ReportSection id="pagos-efectivo" title={t.title} norma={t.norma}>
      <Facts rows={[{ label: t.metric, value: money(mayorImpuestoEstimado, language), strong: true }]} />
      {texts.map((text) => (
        <Prose key={text}>{text}</Prose>
      ))}
      {violations.length > 0 && (
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">{es ? 'Pago no deducible' : 'Non-deductible payment'}</th>
              <th scope="col" className="cifra">{es ? 'Valor' : 'Amount'}</th>
            </tr>
          </thead>
          <tbody>
            {violations.map((v, i) => (
              <tr key={i}>
                <th scope="row">{v.beneficiarioNombre ?? v.beneficiarioNit ?? (es ? 'Beneficiario' : 'Payee')}</th>
                <td className="cifra">{formatCOP(v.monto)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {crosses.length > 0 && (
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">{es ? 'Cruce con exógena, por cuenta' : 'Exogenous information cross, by account'}</th>
              <th scope="col" className="cifra">{es ? 'Diferencia estimada' : 'Estimated difference'}</th>
            </tr>
          </thead>
          <tbody>
            {crosses.map((c, i) => (
              <tr key={i}>
                <th scope="row">
                  {[c.cuenta, c.terceroNit && `NIT ${c.terceroNit}`].filter(Boolean).join(', ')}
                  <span className="block text-n-700">{c.norma}</span>
                </th>
                <td className="cifra">{formatCOP(c.diferenciaEstimada)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Warnings items={data.warnings} language={language} />
    </ReportSection>
  );
}

type LegalReserveRegime =
  | { kind: 'obligatoria'; article: string }
  | { kind: 'no-obligatoria' }
  | { kind: 'desconocida' };

/**
 * Régimen de la reserva legal: obligatoria en S.A. (Art. 452 C.Co.) y Ltda.
 * (Art. 371 C.Co.); en la S.A.S. sólo si los estatutos la prevén
 * (Supersociedades 220-069664/2017). Sin el tipo societario no se afirma nada.
 */
function legalReserveRegime(entityType?: string | null, bylaws?: boolean | null): LegalReserveRegime {
  const kind = (entityType ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  if (kind === 'SAS') {
    return bylaws === true ? { kind: 'obligatoria', article: 'estatutos' } : { kind: 'no-obligatoria' };
  }
  if (kind === 'SA') return { kind: 'obligatoria', article: 'Art. 452 C.Co.' };
  if (kind === 'LTDA') return { kind: 'obligatoria', article: 'Art. 371 C.Co.' };
  return { kind: 'desconocida' };
}

export function ReserveSection({
  data,
  t,
  language = 'es',
  entityType,
  bylawsRequireLegalReserve,
}: SectionProps<ContingencyReserveResult> & {
  entityType?: string | null;
  bylawsRequireLegalReserve?: boolean | null;
}) {
  const es = language === 'es';
  const { reservaSugerida, utilidadNeta, cuentaSugerida, pctUtilidad, gapReservaLegal: gap } = data.data;
  const regime = legalReserveRegime(entityType, bylawsRequireLegalReserve);
  const hasGap = typeof gap === 'number' && gap > 0;

  let gapLabel: string | null = null;
  if (regime.kind === 'obligatoria') {
    gapLabel =
      regime.article === 'estatutos'
        ? es
          ? 'Brecha reserva legal estatutaria'
          : 'Bylaws legal reserve gap'
        : es
          ? `Brecha reserva legal obligatoria (${regime.article})`
          : `Mandatory legal reserve gap (${regime.article})`;
  } else if (regime.kind === 'desconocida') {
    gapLabel = es
      ? 'Diferencia frente al 50 % del capital (referencia)'
      : 'Difference to 50% of capital (reference)';
  }

  return (
    <ReportSection id="reserva" title={t.title} norma={t.norma}>
      <Facts
        rows={[
          { label: t.metric, value: formatCOP(reservaSugerida), strong: true },
          { label: es ? 'Utilidad neta base' : 'Net income base', value: formatCOP(utilidadNeta) },
          { label: es ? 'Cuenta sugerida' : 'Suggested account', value: cuentaSugerida },
          ...(hasGap && gapLabel ? [{ label: gapLabel, value: formatCOP(gap) }] : []),
        ]}
      />
      <Prose>
        {es
          ? `Se recomienda reservar el ${formatPct(pctUtilidad)} de la utilidad neta como colchón fiscal para obligaciones futuras.`
          : `We recommend reserving ${formatPct(pctUtilidad)} of net income as a fiscal cushion for future obligations.`}
      </Prose>
      {typeof gap === 'number' && regime.kind === 'desconocida' && (
        <Prose>
          {es
            ? 'La reserva legal es obligatoria para S.A. y Ltda. (Arts. 452 y 371 C.Co.); en la SAS sólo si los estatutos la prevén. Sin el tipo societario no se evalúa su cumplimiento.'
            : 'The legal reserve is mandatory for S.A. and Ltda. (Arts. 452 and 371 C.Co.); in an SAS only if the bylaws provide for it. Without the entity type, compliance is not assessed.'}
        </Prose>
      )}
      {typeof gap === 'number' && regime.kind === 'no-obligatoria' && (
        <Prose>
          {es
            ? 'En la SAS la reserva legal no es obligatoria salvo que los estatutos la prevean (Supersociedades 220-069664/2017): no hay faltante de reserva obligatoria que reportar.'
            : 'In an SAS the legal reserve is not mandatory unless the bylaws provide for it (Supersociedades 220-069664/2017): there is no mandatory reserve shortfall to report.'}
        </Prose>
      )}
      <Warnings items={data.warnings} language={language} />
    </ReportSection>
  );
}

const ESCENARIOS = [
  ['distribuirTotal', { es: 'Distribuir todo', en: 'Full distribution' }],
  ['capitalizarTotal', { es: 'Capitalizar todo', en: 'Full capitalization' }],
  ['hibrido50_50', { es: 'Mitad y mitad', en: 'Half and half' }],
] as const;

/** Art. 242 E.T. El Art. 36-3 está derogado (Ley 2277/2022): capitalizar tributa como distribuir. */
export function DividendSection({ data, t, language = 'es' }: SectionProps<DividendOptimizerResult>) {
  const es = language === 'es';
  const { escenarios, recomendacion, norma } = data.data;
  const columns: [string, (s: DividendScenario) => DividendScenario[keyof DividendScenario]][] = [
    [es ? 'Impuesto del socio' : 'Shareholder tax', (s) => s.impuestoSocio],
    [es ? 'Neto del socio' : 'Shareholder net', (s) => s.netoSocio],
    [es ? 'Aumento del patrimonio' : 'Equity increase', (s) => s.fortPatrimonio],
    [t.metric, (s) => s.ahorroSocio],
  ];
  return (
    <ReportSection id="dividendos" title={t.title} norma={norma ?? t.norma}>
      <div className="relative overflow-x-auto">
        <table className={cn('tabla sm:min-w-[42rem]', STACKED)}>
          <thead>
            <tr>
              <th scope="col">{es ? 'Escenario' : 'Scenario'}</th>
              {columns.map(([name]) => (
                <th key={name} scope="col" className="cifra">{name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ESCENARIOS.map(([key, label]) => (
              <tr key={key}>
                <th scope="row" className="max-sm:font-semibold!">{label[language]}</th>
                {columns.map(([name, value]) => (
                  <td key={name} data-label={name} className="cifra">{money(value(escenarios[key]), language)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Prose>{recomendacion}</Prose>
      <Warnings items={data.warnings} language={language} />
    </ReportSection>
  );
}
