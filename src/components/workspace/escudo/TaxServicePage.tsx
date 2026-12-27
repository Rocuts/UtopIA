'use client';

/**
 * Pantalla de un servicio de Impuestos que se prepara con el asistente: qué
 * hace, el botón que abre el formulario y los datos de consulta que le sirven.
 */

import type { ReactNode } from 'react';

import { Button } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { AreaShell } from '@/components/workspace/layouts/AreaShell';
import { useLanguage } from '@/context/LanguageContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useAncoraView } from '@/hooks/useAncoraView';
import type { CaseType } from '@/types/platform';
import { FiscalFigures, type FigureKey } from './FiscalFigures';

export function TaxServicePage({
  service,
  caseType,
  children,
}: {
  service: 'defensaDian' | 'devoluciones' | 'planeacionTributaria' | 'preciosTransferencia';
  caseType: CaseType;
  children?: ReactNode;
}) {
  const { t } = useLanguage();
  const { openIntakeForType } = useWorkspace();
  const { title, description, action } = t.elite.areas.escudo.submodules[service];

  return (
    <AreaShell areaAccent="escudo">
      <SectionHeader
        titleAs="h1"
        title={title}
        subtitle={description}
        actions={<Button onClick={() => openIntakeForType(caseType)}>{action}</Button>}
      />
      <p className="mt-2 max-w-2xl text-sm text-n-700">{t.elite.areas.escudo.casesNote}</p>
      {children && <div className="mt-10">{children}</div>}
    </AreaShell>
  );
}

/** Cifras del último informe que el servicio usa como punto de partida. */
export function ServiceFigures({ keys }: { keys: readonly FigureKey[] }) {
  const { t, language } = useLanguage();
  const { view, fiscalAnchor, loading } = useAncoraView();
  const hasFigures = Boolean(fiscalAnchor) || view.hasData;
  return (
    <FiscalFigures
      anchor={fiscalAnchor}
      view={view}
      language={language}
      keys={keys}
      loading={loading && !hasFigures}
      title={t.elite.areas.escudo.figuresTitle}
    />
  );
}
