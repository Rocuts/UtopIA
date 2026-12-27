import type { Metadata } from 'next';

import { Footer } from '@/components/layout/Footer';
import { Header } from '@/components/layout/Header';
import { PoliticaPrivacidad } from '@/components/privacy/PoliticaPrivacidad';
import { versionPolitica } from '@/lib/privacy/politica';
import { leerResponsable } from '@/lib/privacy/responsable';

export const metadata: Metadata = {
  title: 'Política de tratamiento de datos personales',
  description:
    'Qué datos tratamos, para qué, con qué proveedores, cuánto los conservamos y cómo ejercer sus derechos (Ley 1581 de 2012).',
};

// Los datos del responsable salen del entorno en cada petición: la versión que
// se muestra debe ser la misma que registra /api/privacidad/autorizacion.
export const dynamic = 'force-dynamic';

export default function PrivacidadPage() {
  const responsable = leerResponsable();
  return (
    <>
      <Header />
      <PoliticaPrivacidad responsable={responsable} version={versionPolitica(responsable)} />
      <Footer />
    </>
  );
}
