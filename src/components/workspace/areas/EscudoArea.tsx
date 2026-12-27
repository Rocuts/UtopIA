'use client';

/**
 * Impuestos: las cifras fiscales del último informe, de dónde sale cada una, y
 * debajo las alertas, los vencimientos y el riesgo ante la DIAN.
 */

import { useRouter } from 'next/navigation';

import { SectionHeader } from '@/components/ui/SectionHeader';
import { Button } from '@/components/ui/Button';
import { DueDates } from '@/components/workspace/escudo/DueDates';
import { FiscalAlertsPanel } from '@/components/workspace/escudo/FiscalAlertsPanel';
import { FiscalFigures } from '@/components/workspace/escudo/FiscalFigures';
import { RiskReading } from '@/components/workspace/escudo/RiskReading';
import { useLanguage } from '@/context/LanguageContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useAncoraView } from '@/hooks/useAncoraView';
import { BalanceUnread } from './shared/links';

export function EscudoArea() {
  const { t, language } = useLanguage();
  const escudo = t.elite.areas.escudo;
  const router = useRouter();
  const { setActiveCaseType, setActiveMode } = useWorkspace();
  const { view, fiscalAnchor, riskScore, alertas, loading, failed } = useAncoraView();

  const hasFigures = Boolean(fiscalAnchor) || view.hasData;
  const isLoading = loading && !hasFigures;
  const periodo = fiscalAnchor?.fuente?.periodo || view.meta.periodoActual;

  const uploadBalance = () => {
    setActiveCaseType('niif_report');
    setActiveMode('pipeline');
    router.push('/workspace');
  };

  const periodText = periodo && `${escudo.overview.period} ${periodo}`;
  // «Empresa, periodo 2026» o, sin empresa, «Periodo 2026».
  const source = [view.meta.empresa, view.meta.empresa ? periodText?.toLowerCase() : periodText]
    .filter(Boolean)
    .join(', ');
  const subtitle = isLoading
    ? escudo.overview.loading
    : hasFigures
      ? [source && `${source}.`, escudo.overview.withData].filter(Boolean).join(' ')
      : failed
        ? <BalanceUnread language={language} />
        : escudo.overview.empty;

  return (
    <div data-modulo="escudo">
      <SectionHeader
        titleAs="h1"
        title={escudo.concept}
        subtitle={<span role="status">{subtitle}</span>}
        actions={!isLoading && !failed && !hasFigures && <Button onClick={uploadBalance}>{escudo.overview.upload}</Button>}
      />

      <div className="mt-8">
        <FiscalFigures anchor={fiscalAnchor} view={view} language={language} loading={isLoading} />
      </div>
      <p className="mt-6 max-w-3xl text-sm leading-body text-n-700">{escudo.fiscalAnchor.disclaimer}</p>

      <div className="mt-12 space-y-12">
        {alertas.length > 0 && <FiscalAlertsPanel alertas={alertas} language={language} />}

        {fiscalAnchor && fiscalAnchor.calendarioDian.vencimientos.length > 0 && (
          <DueDates calendar={fiscalAnchor.calendarioDian} language={language} />
        )}

        {riskScore && (
          <section aria-labelledby="riesgo-dian">
            <h2 id="riesgo-dian" className="font-heading text-xl leading-display text-n-1000">
              {escudo.risk.title}
            </h2>
            <div className="mt-3 max-w-3xl space-y-4">
              <RiskReading risk={riskScore} language={language} />
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
