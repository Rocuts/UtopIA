import type { Metadata } from 'next';

import { AdminPrivacidad } from '@/components/admin/AdminPrivacidad';

export const metadata: Metadata = {
  title: 'Solicitudes de datos personales',
  robots: { index: false, follow: false },
};

export default function AdminPrivacidadPage() {
  return <AdminPrivacidad />;
}
