'use client';

import { AskAssistant } from '@/components/workspace/areas/shared/AskAssistant';
import { ValorArea } from '@/components/workspace/areas/ValorArea';
import { AreaShell } from '@/components/workspace/layouts/AreaShell';
import { useLanguage } from '@/context/LanguageContext';

export default function ValorPage() {
  const { language } = useLanguage();
  const es = language === 'es';
  return (
    <AreaShell areaAccent="valor">
      <ValorArea />
      <AskAssistant
        hint={
          es
            ? 'Tasa de descuento, múltiplos, flujos descontados, NIIF 13 o estructura de capital. Responde con sus supuestos.'
            : 'Discount rate, multiples, discounted cash flow, IFRS 13 or capital structure. Answers state their assumptions.'
        }
        placeholder={es ? '¿Qué múltiplo se usa para una empresa de servicios?' : 'Which multiple applies to a services company?'}
      />
    </AreaShell>
  );
}
