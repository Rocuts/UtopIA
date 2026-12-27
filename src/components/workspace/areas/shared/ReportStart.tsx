'use client';

/**
 * Página de un informe que parte de un documento del usuario: qué hace, qué se
 * necesita y qué se obtiene. No guarda ni muestra cifras de la empresa.
 *
 * Sin `action` no hay proceso detrás y la página lo dice («en preparación»).
 */
import type { ReactNode } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { Button } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { AreaShell, type AreaAccent } from '@/components/workspace/layouts/AreaShell';
import type { CaseType } from '@/types/platform';

interface ReportStartProps {
  area: AreaAccent;
  title: string;
  description: string;
  start?: { caseType: CaseType; action: string; needs: string; result: string };
  children?: ReactNode;
}

export function ReportStart({ area, title, description, start, children }: ReportStartProps) {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const { openIntakeForType } = useWorkspace();
  const ds = t.elite.dataStatus;

  return (
    <AreaShell areaAccent={area}>
      <div data-module-status={start ? 'intake' : 'in-preparation'}>
        <SectionHeader titleAs="h1" title={title} subtitle={description} />
        {start ? (
          <>
            <dl className="mt-8 max-w-3xl border-t border-n-900 text-md text-n-900">
              {[
                [es ? 'Qué necesita' : 'What you need', start.needs],
                [es ? 'Qué obtiene' : 'What you get', start.result],
                [
                  es ? 'Dónde queda' : 'Where it is kept',
                  es
                    ? 'En el historial de consultas. Sin datos de su empresa en esta página.'
                    : 'In the consultation history. No data from your company on this page.',
                ],
              ].map(([term, text]) => (
                <div key={term} className="grid gap-x-8 gap-y-1 border-b border-n-200 py-3 sm:grid-cols-[11rem_1fr]">
                  <dt className="text-n-700">{term}</dt>
                  <dd className="leading-normal">{text}</dd>
                </div>
              ))}
            </dl>
            <Button className="mt-6" onClick={() => openIntakeForType(start.caseType)}>
              {start.action}
            </Button>
          </>
        ) : (
          <div role="status" className="mt-8 max-w-2xl text-md leading-normal">
            <p className="font-semibold text-n-1000">{ds.moduleInPreparationNotice}</p>
            <p className="mt-1 text-n-700">{ds.moduleInPreparationBody}</p>
            {children && <p className="mt-3 text-n-700">{children}</p>}
          </div>
        )}
      </div>
    </AreaShell>
  );
}
