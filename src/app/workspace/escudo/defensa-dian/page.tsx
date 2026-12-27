'use client';

import { DIAN_ACT_LABEL, DIAN_ACTS, DIAN_TERM_EN } from '@/components/workspace/escudo/dian-acts';
import { TaxServicePage } from '@/components/workspace/escudo/TaxServicePage';
import { useLanguage } from '@/context/LanguageContext';
import { classificationFromKind } from '@/lib/agents/financial/escudo-survival/fiscal-agent/tools/dian-letter-builder';

export default function DefensaDianPage() {
  const { t, language } = useLanguage();
  const sub = t.elite.areas.escudo.submodules.defensaDian;
  return (
    <TaxServicePage service="defensaDian" caseType="dian_defense">
      <h2 className="font-heading text-xl leading-display text-n-1000">{sub.actsTitle}</h2>
      <table className="tabla mt-2 max-w-4xl">
        <thead>
          <tr>
            <th scope="col">{sub.act}</th>
            <th scope="col">{sub.term}</th>
          </tr>
        </thead>
        <tbody>
          {DIAN_ACTS.map((kind) => (
            <tr key={kind}>
              <th scope="row" className="w-2/5 font-semibold sm:w-64">{DIAN_ACT_LABEL[kind][language]}</th>
              <td className="text-n-800">
                {language === 'es' ? classificationFromKind(kind).plazoRespuesta : DIAN_TERM_EN[kind]}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TaxServicePage>
  );
}
