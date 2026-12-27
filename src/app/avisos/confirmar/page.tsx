import type { Metadata } from 'next';
import { Footer } from '@/components/layout/Footer';
import { Header } from '@/components/layout/Header';
import { verifyConfirmToken } from '@/lib/notifications/unsubscribe-token';
import { ConfirmForm } from './ConfirmForm';

export const metadata: Metadata = {
  title: 'Confirmar avisos por correo',
  robots: { index: false, follow: false },
  // La dirección lleva la firma del enlace: no se comparte con otros sitios.
  referrer: 'same-origin',
};

type Params = Record<string, string | string[] | undefined>;

export default async function ConfirmarAvisosPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const id = typeof params.id === 'string' ? params.id : '';
  const token = typeof params.token === 'string' ? params.token : '';
  return (
    <>
      <Header />
      <ConfirmForm id={id} token={token} initial={verifyConfirmToken(id, token) ? 'ready' : 'invalid'} />
      <Footer />
    </>
  );
}
