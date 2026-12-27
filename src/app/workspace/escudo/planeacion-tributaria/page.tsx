'use client';

import { ServiceFigures, TaxServicePage } from '@/components/workspace/escudo/TaxServicePage';

export default function PlaneacionTributariaPage() {
  return (
    <TaxServicePage service="planeacionTributaria" caseType="tax_planning">
      <ServiceFigures keys={['f01', 'f02', 'f09', 'f10']} />
    </TaxServicePage>
  );
}
