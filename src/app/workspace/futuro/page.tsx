'use client';

import { AskAssistant } from '@/components/workspace/areas/shared/AskAssistant';
import { FuturoArea } from '@/components/workspace/areas/FuturoArea';
import { AreaShell } from '@/components/workspace/layouts/AreaShell';
import { useLanguage } from '@/context/LanguageContext';

export default function FuturoPage() {
  const { language } = useLanguage();
  const es = language === 'es';
  return (
    <AreaShell areaAccent="futuro">
      <FuturoArea />
      <AskAssistant
        hint={
          es
            ? 'VPN, TIR, costo de capital, incentivos ZOMAC o de zona franca, o el efecto de la inflación y la TRM en su proyecto.'
            : 'NPV, IRR, cost of capital, ZOMAC or free-zone incentives, or the effect of inflation and the exchange rate on your project.'
        }
        placeholder={es ? '¿Es viable abrir una bodega en Cali?' : 'Is opening a warehouse in Cali viable?'}
      />
    </AreaShell>
  );
}
