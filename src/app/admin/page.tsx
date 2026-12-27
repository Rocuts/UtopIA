import type { Metadata } from 'next';
import { AdminConsole } from '@/components/admin/AdminConsole';

export const metadata: Metadata = {
  title: 'Registro de actividad',
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminConsole />;
}
