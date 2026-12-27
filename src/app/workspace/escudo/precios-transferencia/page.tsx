'use client';

import { TaxServicePage } from '@/components/workspace/escudo/TaxServicePage';
import { useLanguage } from '@/context/LanguageContext';
import {
  TP_UMBRAL_INGRESOS_UVT,
  TP_UMBRAL_PATRIMONIO_UVT,
} from '@/lib/agents/financial/transfer-pricing/lib/deterministic';

export default function PreciosTransferenciaPage() {
  const { t, language } = useLanguage();
  const sub = t.elite.areas.escudo.submodules.preciosTransferencia;
  const uvt = (n: number) => `${n.toLocaleString(language === 'es' ? 'es-CO' : 'en-US')} UVT`;
  return (
    <TaxServicePage service="preciosTransferencia" caseType="transfer_pricing">
      <h2 className="font-heading text-xl leading-display text-n-1000">{sub.thresholdsTitle}</h2>
      <table className="tabla mt-2 max-w-3xl">
        <thead>
          <tr>
            <th scope="col">{sub.criterion}</th>
            <th scope="col" className="cifra">{sub.threshold}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{sub.equity}</th>
            <td className="cifra">{uvt(TP_UMBRAL_PATRIMONIO_UVT)}</td>
          </tr>
          <tr>
            <th scope="row">{sub.income}</th>
            <td className="cifra">{uvt(TP_UMBRAL_INGRESOS_UVT)}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-4 max-w-3xl text-sm leading-body text-n-800">{sub.thresholdsNote}</p>
    </TaxServicePage>
  );
}
