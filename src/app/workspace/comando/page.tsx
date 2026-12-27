// ---------------------------------------------------------------------------
// /workspace/comando — Indicadores.
//
// Server Component: lee el balance del último periodo abierto y calcula los
// indicadores. Sin balance, la pantalla dice qué falta y ofrece un ejemplo que
// pasa por este mismo cálculo.
// ---------------------------------------------------------------------------

import {
  PillarsCommandCenter,
  type IndicatorReportData,
  type PillarsCommandCenterProps,
} from '@/components/workspace/pillars/PillarsCommandCenter';
import { buildExampleBalance } from '@/components/workspace/pillars/example-balance';
import { aggregatePillars } from '@/lib/pillars/service';
import {
  findComparativePeriod,
  getCachedPreprocessedBalance,
  getLatestOpenPeriod,
} from '@/lib/cache/preprocessed-balance';
import { getOrCreateWorkspace } from '@/lib/db/workspace';
import { buildValorBarSeries } from '@/lib/pillars/valor-bars';
import { buildEscudoBarSeries } from '@/lib/pillars/escudo-bars';
import { buildFuturoBarSeries } from '@/lib/pillars/futuro-bars';
import { runMonteCarlo } from '@/lib/pillars/monte-carlo';
import { buildPnlBridge } from '@/lib/pillars/pnl-bridge';
import { ingresosNetosPeriodo, mesesCubiertos } from '@/lib/pillars/shared-metrics';
import { buildRunway } from '@/lib/kpis/runway';
import type { PreprocessedBalance } from '@/lib/preprocessing/trial-balance';

export const dynamic = 'force-dynamic'; // workspace cookie obliga SSR per request

function buildReport(balance: PreprocessedBalance): IndicatorReportData {
  const snap = balance.primary;
  const ct = snap.controlTotals;

  // Runway 36 meses · 3 escenarios (src/lib/kpis/runway.ts). Flujos mensuales =
  // ingresos netos y egresos del periodo divididos por los MESES CUBIERTOS
  // (ratios-kpis-03, NM-01): sin duración derivable no hay runway ni Monte
  // Carlo. Los escenarios conservador/agresivo son supuestos de sensibilidad
  // sobre los ingresos, rotulados en RUNWAY_ESCENARIOS.
  const meses = mesesCubiertos(snap);
  // Cuenta que explica el descuadre, si la revisión del balance la encontró (R3).
  const gap = snap.curator?.balanceGapAttribution;

  return {
    pillars: aggregatePillars({ snapshot: snap, comparative: balance.comparative ?? undefined }),
    previousPillars: balance.comparative ? aggregatePillars({ snapshot: balance.comparative }) : undefined,
    // Bloques disjuntos que cierran al centavo contra la utilidad neta
    // (ratios-kpis-13). Si no cierra, no se pinta.
    pnlBridge: buildPnlBridge(snap) ?? undefined,
    runway: buildRunway({
      ingresosPeriodo: ingresosNetosPeriodo(ct),
      egresosPeriodo: ct.gastos,
      cajaInicial: ct.efectivoCuenta11,
      meses,
      desde: new Date(),
    }),
    gapAttribution: gap && {
      accountCode: gap.accountCode,
      accountName: gap.accountName,
      amountCop: gap.amountCop,
    },
    valorTrend: buildValorBarSeries(balance),
    escudoTrend: buildEscudoBarSeries(balance),
    futuroTrend: buildFuturoBarSeries(balance),
    balance,
    monteCarlo: meses !== null ? runMonteCarlo(snap) : undefined,
  };
}

const withoutData = (loadFailed: boolean): PillarsCommandCenterProps => ({
  demo: true,
  example: buildReport(buildExampleBalance()),
  loadFailed,
});

/**
 * El `try/catch` vive aquí y no alrededor del JSX: React no renderiza al
 * construir el elemento, así que un `catch` ahí no atraparía un fallo del
 * componente (de eso se encarga `error.tsx`).
 */
async function loadProps(): Promise<PillarsCommandCenterProps> {
  try {
    const ws = await getOrCreateWorkspace();
    const latestPeriod = await getLatestOpenPeriod(ws.id);
    if (!latestPeriod) return withoutData(false);

    const comparative = await findComparativePeriod(ws.id, latestPeriod);
    const { balance } = await getCachedPreprocessedBalance(ws.id, latestPeriod.id, comparative?.id);
    if (!balance) return withoutData(false);

    return { ...buildReport(balance), demo: false };
  } catch (err) {
    console.warn('[/workspace/comando] no se pudo leer el balance:', err);
    return withoutData(true);
  }
}

export default async function ComandoPage() {
  return <PillarsCommandCenter {...await loadProps()} />;
}
