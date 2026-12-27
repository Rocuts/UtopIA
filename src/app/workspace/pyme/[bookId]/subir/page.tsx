import { AnotarView } from '@/components/workspace/pyme/AnotarView';

export default async function PymeAnotarPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  return <AnotarView bookId={bookId} />;
}
