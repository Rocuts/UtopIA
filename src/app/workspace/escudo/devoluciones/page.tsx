'use client';

import { ServiceFigures, TaxServicePage } from '@/components/workspace/escudo/TaxServicePage';

export default function DevolucionesPage() {
  return (
    <TaxServicePage service="devoluciones" caseType="tax_refund">
      <ServiceFigures keys={['saldo', 'f03', 'f04']} />
    </TaxServicePage>
  );
}
