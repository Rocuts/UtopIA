/**
 * Copia de la lista de ERP conectados en este navegador: sólo proveedor, fechas
 * y nombre. La lista que vale es la del servidor (`erp-connections-store.ts`);
 * ésta se muestra mientras responde y guarda la fecha de la última lectura.
 */
import type { ERPProvider } from '@/lib/erp/types';

export const ERP_CONNECTIONS_KEY = 'utopia_erp_connections';

export interface StoredConnection {
  provider: ERPProvider;
  connectedAt: string;
  lastSync: string | null;
  companyName: string;
}

export const ERP_NAMES: Record<string, string> = {
  alegra: 'Alegra',
  siigo: 'Siigo',
  helisa: 'Helisa',
  world_office: 'World Office',
  contapyme: 'ContaPyme',
  sap_b1: 'SAP Business One',
  sap_s4hana: 'SAP S/4HANA Cloud',
  oracle_fusion: 'Oracle Fusion ERP Cloud',
  dynamics_365: 'Dynamics 365',
  quickbooks: 'QuickBooks Online',
  xero: 'Xero',
  odoo: 'Odoo',
};

type Almacen = Pick<Storage, 'getItem' | 'setItem'>;

const encode = (list: StoredConnection[]) => btoa(encodeURIComponent(JSON.stringify(list)));

/** Copia sólo los campos conocidos: lo demás que traiga la entrada no pasa. */
function soloDatosVisibles(raw: unknown): StoredConnection | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  if (typeof c.provider !== 'string') return null;
  // En el formato anterior el nombre podía ser el usuario de acceso.
  const anterior = 'credentials' in c;
  return {
    provider: c.provider as ERPProvider,
    connectedAt: typeof c.connectedAt === 'string' ? c.connectedAt : '',
    lastSync: typeof c.lastSync === 'string' ? c.lastSync : null,
    companyName: typeof c.companyName === 'string' && !anterior ? c.companyName : ERP_NAMES[c.provider] ?? c.provider,
  };
}

export function saveConnections(almacen: Almacen, list: StoredConnection[]): void {
  const limpias = list.map(soloDatosVisibles).filter((c) => c !== null);
  almacen.setItem(ERP_CONNECTIONS_KEY, encode(limpias));
}

/** Lee la lista y, si el formato guardado es anterior, la reescribe en el actual. */
export function loadConnections(almacen: Almacen): StoredConnection[] {
  const guardado = almacen.getItem(ERP_CONNECTIONS_KEY);
  if (!guardado) return [];
  let decoded: unknown;
  try {
    decoded = JSON.parse(decodeURIComponent(atob(guardado)));
  } catch {
    return [];
  }
  if (!Array.isArray(decoded)) return [];
  const list = decoded.map(soloDatosVisibles).filter((c) => c !== null);
  if (encode(list) !== guardado) saveConnections(almacen, list);
  return list;
}

/** `/api/erp/connect` devuelve `credentialId` sólo cuando la conexión quedó guardada. */
export function quedoGuardada(httpOk: boolean, body: unknown): boolean {
  const id = (body as { credentialId?: unknown } | null)?.credentialId;
  return httpOk && typeof id === 'string' && id !== '';
}
