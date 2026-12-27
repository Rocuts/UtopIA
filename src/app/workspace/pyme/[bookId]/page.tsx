import { BookWorkspace } from '@/components/workspace/pyme/BookWorkspace';

interface PageProps {
  params: Promise<{ bookId: string }>;
  searchParams: Promise<{ ver?: string | string[] }>;
}

/** `?ver=revisar` abre directamente lo leído de fotos que falta confirmar. */
export default async function PymeBookPage({ params, searchParams }: PageProps) {
  const [{ bookId }, { ver }] = await Promise.all([params, searchParams]);
  return <BookWorkspace bookId={bookId} initialTab={ver === 'revisar' ? 'upload' : 'ledger'} />;
}
