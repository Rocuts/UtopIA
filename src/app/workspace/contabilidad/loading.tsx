import { LoadingRows } from '@/components/workspace/accounting/ui';

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 pt-8 pb-20 md:px-9">
      <div aria-hidden="true" className="mb-10 h-9 w-56 rounded-xs bg-n-100" />
      <LoadingRows label="Cargando…" />
    </div>
  );
}
