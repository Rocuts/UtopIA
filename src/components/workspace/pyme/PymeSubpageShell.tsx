/** Marco común de las pantallas de «Mi negocio». El menú lateral ya lleva de vuelta. */
import { PymeBottomNav } from '@/components/workspace/pyme/PymeBottomNav';

export function PymeSubpageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full w-full flex-col">
      <div className="mx-auto w-full max-w-5xl flex-1 px-5 pt-8 pb-16 md:px-9">{children}</div>
      <PymeBottomNav />
    </div>
  );
}
