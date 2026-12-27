'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { useWorkspace } from '@/context/WorkspaceContext';

/** Acción principal del espacio de trabajo: preparar un informe NIIF. */
export function NiifEliteButton({ className }: { className?: string }) {
  const { t } = useLanguage();
  const { setActiveCaseType, setActiveMode, setIntakeModalOpen } = useWorkspace();
  const router = useRouter();

  return (
    <Button
      type="button"
      data-testid="niif-elite-cta"
      className={className}
      onClick={() => {
        setActiveCaseType('niif_report');
        setActiveMode('pipeline');
        setIntakeModalOpen(true);
        // El modal y la corrida se muestran en /workspace.
        router.push('/workspace');
      }}
    >
      {t.elite.niifEliteCTA}
    </Button>
  );
}

export default NiifEliteButton;
