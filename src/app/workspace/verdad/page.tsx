/**
 * Auditoría. Las cifras salen del último informe NIIF o, en su defecto, de una
 * auditoría completa guardada; nunca de KPIs de demostración ni de una opinión
 * fijada aquí (auditoría ratios-kpis-12).
 */
import { VerdadArea } from '@/components/workspace/areas/VerdadArea';
import { AreaShell } from '@/components/workspace/layouts/AreaShell';

export default function VerdadPage() {
  return (
    <AreaShell areaAccent="verdad">
      <VerdadArea />
    </AreaShell>
  );
}
