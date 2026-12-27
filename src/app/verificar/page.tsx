import type { Metadata } from 'next';
import { Footer } from '@/components/layout/Footer';
import { Header } from '@/components/layout/Header';
import { VerifyReport } from './VerifyReport';

export const metadata: Metadata = {
  title: 'Verificar un informe',
  description:
    'Compruebe si un informe financiero corresponde a una versión emitida y firmada por la plataforma.',
  alternates: { canonical: '/verificar' },
};

export default function VerificarPage() {
  return (
    <>
      <Header />
      <VerifyReport />
      <Footer />
    </>
  );
}
