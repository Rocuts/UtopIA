import type { Metadata } from 'next';
import { VerifyReport } from './VerifyReport';

export const metadata: Metadata = {
  title: 'Verificar un informe',
  description:
    'Compruebe si un informe financiero corresponde a una versión emitida y firmada por la plataforma.',
  alternates: { canonical: '/verificar' },
};

export default function VerificarPage() {
  return <VerifyReport />;
}
