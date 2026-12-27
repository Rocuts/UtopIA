'use client';

import { EscudoArea } from '@/components/workspace/areas/EscudoArea';
import { AreaShell } from '@/components/workspace/layouts/AreaShell';

export default function EscudoPage() {
  return (
    <AreaShell areaAccent="escudo">
      <EscudoArea />
    </AreaShell>
  );
}
