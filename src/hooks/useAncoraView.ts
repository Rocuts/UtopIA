'use client';

// ---------------------------------------------------------------------------
// useAncoraView — fuente única del view-model AncoraView + bundle fiscal.
// ---------------------------------------------------------------------------
// Lee el Âncora + FiscalSnapshot del último reporte completado
// (`lastCompletedReport.report`, localStorage — flujo same-session). Si faltan,
// hace fallback best-effort a `GET /api/escudo/fiscal-anchor` (sobrevive refresh
// / multi-dispositivo). `view` SIEMPRE es un AncoraView válido (hasData:false
// cuando no hay datos ⇒ las áreas muestran su estado demo/placeholder).
//
// Bundle (aditivo, retro-compatible): además de `view` + `loading`, expone el
// `fiscalAnchor` / `riskScore` / `alertas` que El Escudo consume directo. Las
// alertas con id gestionado por DB SOLO vienen del GET, así que el GET se
// dispara también cuando la fuente local ya tiene datos (para enriquecerlas),
// igual que hacía `escudo/page.tsx` en su segundo effect.
// ---------------------------------------------------------------------------

import { useMemo } from 'react';

import { useWorkspace } from '@/context/WorkspaceContext';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { deriveAncoraView } from '@/lib/ancora/derive-ancora-view';
import type { AncoraView } from '@/lib/ancora/ancora-view';
import type { NiifAncora } from '@/lib/agents/financial/ancora/types';
import type { FiscalSnapshot, FiscalRiskScore } from '@/lib/agents/financial/types';
import type { FiscalAnchorBlock } from '@/lib/agents/financial/escudo-survival/fiscal-anchor/types';
import type { AlertView } from '@/lib/sentinel/alert-view';

export interface AncoraViewBundle {
  view: AncoraView;
  loading: boolean;
  /** No se pudo consultar el servidor y no hay informe en este navegador. */
  failed: boolean;
  fiscalAnchor: FiscalAnchorBlock | undefined;
  riskScore: FiscalRiskScore | undefined;
  alertas: AlertView[];
}

interface FiscalAnchorGetResponse {
  hasData?: boolean;
  ancora?: NiifAncora | null;
  fiscalSnapshot?: FiscalSnapshot | null;
  alertas?: AlertView[];
}

export function useAncoraView(): AncoraViewBundle {
  const { lastCompletedReport } = useWorkspace();
  const report = lastCompletedReport?.report ?? null;

  const localAncora: NiifAncora | null = report?.ancora ?? null;
  const localSnapshot: FiscalSnapshot | null = report?.fiscalSnapshot ?? null;
  const name = report?.company?.name;
  const nit = report?.company?.nit;

  const local = useMemo(
    () => deriveAncoraView(localAncora, localSnapshot, toCompany(name, nit)),
    [localAncora, localSnapshot, name, nit],
  );
  const haveLocalData = local.hasData || Boolean(localSnapshot);

  // SIEMPRE intentamos el GET workspace-aware, y se repite con cada reporte:
  //  - si NO hay datos locales: para hidratar view/anchor/riskScore/alertas.
  //  - si SÍ hay datos locales: solo para enriquecer `alertas` con ids DB
  //    (las alertas del snapshot local no tienen id gestionado por DB).
  const load = useMemo(() => {
    void localAncora;
    void localSnapshot;
    void nit;
    return () => fetchFiscalAnchor();
  }, [localAncora, localSnapshot, nit]);
  const { data: remote, loading, error } = useAsyncResource(load);

  // Lo local manda; lo remoto sólo rellena cuando no hay reporte en la sesión.
  const remoteView = useMemo(() => {
    if (haveLocalData || !remote) return null;
    const view = deriveAncoraView(
      remote.ancora ?? null,
      remote.fiscalSnapshot ?? null,
      toCompany(name, nit),
    );
    return view.hasData ? view : null;
  }, [haveLocalData, remote, name, nit]);
  const snapshot = haveLocalData ? localSnapshot : (remote?.fiscalSnapshot ?? null);

  return {
    view: remoteView ?? local,
    loading: loading && !haveLocalData,
    failed: error !== null && !haveLocalData && !remote?.hasData,
    fiscalAnchor: snapshot?.anchor ?? undefined,
    riskScore: snapshot?.riskScore ?? undefined,
    alertas: remote?.alertas ?? NO_ALERTAS,
  };
}

const NO_ALERTAS: AlertView[] = [];

function toCompany(name: string | undefined, nit: string | undefined) {
  return name === undefined || nit === undefined ? undefined : { name, nit };
}

let inFlight: Promise<FiscalAnchorGetResponse> | null = null;

/**
 * La franja, el puente y la pantalla la piden a la vez al montarse: comparten
 * la petición en curso. No se aborta con quien se desmonta, porque la esperan
 * los demás; `useAsyncResource` ya descarta la respuesta que nadie espera.
 */
function fetchFiscalAnchor(): Promise<FiscalAnchorGetResponse> {
  inFlight ??= fetch('/api/escudo/fiscal-anchor')
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<FiscalAnchorGetResponse>;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}
