'use client';

/**
 * ERPConnector — tabla de programas contables: qué entrega cada uno, si está
 * conectado, cuándo se leyó y la acción que sigue.
 *
 * La lista de conexiones es la de la empresa en el servidor, donde también viven
 * las llaves (`erp-connections-store.ts`).
 */

import { Fragment, useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { XIcon } from '@/components/ui/icons';
import { useLanguage } from '@/context/LanguageContext';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import type { ERPProvider } from '@/lib/erp/types';
import { controlClass, Notice, TableScroll, TextLink } from './accounting/ui';
import { ERP_NAMES, quedoGuardada } from './erp-connections';
import {
  disconnectErp,
  markErpRead,
  refreshErpConnections,
  useErpConnections,
  type DisconnectOutcome,
  type ErpConnection,
} from './erp-connections-store';

// ─── Provider data ───────────────────────────────────────────────────────────

type Capability = 'PUC' | 'DIAN' | 'Balance' | 'Facturas' | 'Movimientos' | 'Contactos';

interface Provider {
  id: ERPProvider;
  name: string;
  capabilities: Capability[];
}

const provider = (id: ERPProvider, capabilities: Capability[]): Provider => ({
  id,
  name: ERP_NAMES[id] ?? id,
  capabilities,
});

const COLOMBIAN_PROVIDERS: Provider[] = [
  provider('alegra', ['PUC', 'DIAN', 'Balance', 'Facturas', 'Contactos']),
  provider('siigo', ['PUC', 'DIAN', 'Balance', 'Facturas', 'Movimientos']),
  provider('helisa', ['PUC', 'DIAN', 'Balance', 'Movimientos']),
  provider('world_office', ['PUC', 'DIAN', 'Balance', 'Facturas']),
  provider('contapyme', ['PUC', 'DIAN', 'Balance']),
];

const INTERNATIONAL_PROVIDERS: Provider[] = [
  provider('sap_b1', ['Balance', 'Facturas', 'Movimientos', 'Contactos']),
  provider('dynamics_365', ['Balance', 'Facturas', 'Movimientos', 'Contactos']),
  provider('quickbooks', ['Balance', 'Facturas', 'Contactos']),
  provider('xero', ['Balance', 'Facturas', 'Contactos']),
  provider('odoo', ['PUC', 'Balance', 'Facturas', 'Movimientos', 'Contactos']),
];

const LISTED = new Set([...COLOMBIAN_PROVIDERS, ...INTERNATIONAL_PROVIDERS].map((p) => p.id));

const CAPABILITY_LABELS: Record<Capability, { es: string; en: string }> = {
  PUC: { es: 'plan de cuentas', en: 'chart of accounts' },
  DIAN: { es: 'reportes DIAN', en: 'DIAN reports' },
  Balance: { es: 'balance de prueba', en: 'trial balance' },
  Facturas: { es: 'facturas', en: 'invoices' },
  Movimientos: { es: 'movimientos', en: 'journal entries' },
  Contactos: { es: 'terceros', en: 'third parties' },
};

function capabilityList(provider: Provider, language: 'es' | 'en'): string {
  const text = provider.capabilities.map((c) => CAPABILITY_LABELS[c][language]).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ─── Field definitions ───────────────────────────────────────────────────────

interface FieldDef {
  key: string;
  label: string;
  placeholder: string;
  secret?: boolean;
  required?: boolean;
  hint?: string;
}

function getFieldsForProvider(provider: ERPProvider): FieldDef[] {
  switch (provider) {
    case 'alegra':
      return [
        { key: 'username', label: 'Correo de Alegra', placeholder: 'usuario@empresa.com', required: true, hint: 'El correo con el que inicia sesión en Alegra' },
        { key: 'apiToken', label: 'API Token', placeholder: 'Token de la configuración de Alegra', secret: true, required: true, hint: 'Encuentre su API Token en Alegra > Configuración > Integraciones' },
      ];
    case 'siigo':
      return [
        { key: 'username', label: 'Usuario (correo)', placeholder: 'usuario@empresa.com', required: true },
        { key: 'apiKey', label: 'Access Key', placeholder: 'Clave de acceso de Siigo', secret: true, required: true, hint: 'Configuración > Alianzas e Integraciones > Credenciales' },
      ];
    case 'helisa':
      return [
        { key: 'baseUrl', label: 'URL del servidor', placeholder: 'https://miempresa.helisa.com/KansasWS', required: true },
        { key: 'apiKey', label: 'Clave HMAC', placeholder: 'Clave de firma proporcionada por Helisa', secret: true, required: true },
      ];
    case 'world_office':
      return [
        { key: 'baseUrl', label: 'URL del tenant', placeholder: 'https://miempresa.worldoffice.cloud', required: true },
        { key: 'apiToken', label: 'JWT Token', placeholder: 'Token de Configuración General > API', secret: true, required: true },
      ];
    case 'contapyme':
      return [
        { key: 'baseUrl', label: 'URL del servidor', placeholder: 'https://miempresa.contapyme.com', required: true },
        { key: 'apiToken', label: 'API Token', placeholder: 'Token de autenticación', secret: true, required: true },
      ];
    case 'sap_b1':
      return [
        { key: 'baseUrl', label: 'URL del Service Layer', placeholder: 'https://servidor:50000', required: true },
        { key: 'username', label: 'Usuario SAP', placeholder: 'manager', required: true },
        { key: 'password', label: 'Contraseña', placeholder: '', secret: true, required: true },
        { key: 'databaseName', label: 'Base de datos (CompanyDB)', placeholder: 'SBODEMOCO', required: true },
      ];
    case 'dynamics_365':
      return [
        { key: 'tenantId', label: 'Tenant ID (Azure AD)', placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', required: true },
        { key: 'clientId', label: 'Client ID', placeholder: 'ID de aplicación registrada en Azure', required: true },
        { key: 'clientSecret', label: 'Client Secret', placeholder: '', secret: true, required: true },
        { key: 'companyId', label: 'Company ID (BC)', placeholder: 'ID de la empresa en Business Central', required: true },
      ];
    case 'quickbooks':
      return [
        { key: 'clientId', label: 'Client ID', placeholder: 'ID de app en developer.intuit.com', required: true },
        { key: 'clientSecret', label: 'Client Secret', placeholder: '', secret: true, required: true },
        { key: 'refreshToken', label: 'Refresh Token', placeholder: 'Token de refresco OAuth', secret: true, required: true },
        { key: 'companyId', label: 'Realm ID (Company)', placeholder: 'ID numérico de la empresa', required: true },
      ];
    case 'xero':
      return [
        { key: 'clientId', label: 'Client ID', placeholder: 'ID de app en developer.xero.com', required: true },
        { key: 'clientSecret', label: 'Client Secret', placeholder: '', secret: true, required: true },
        { key: 'refreshToken', label: 'Refresh Token', placeholder: 'Token OAuth', secret: true, required: true },
        { key: 'tenantId', label: 'Tenant ID (xero-tenant-id)', placeholder: 'ID de la organización Xero', required: true },
      ];
    case 'odoo':
      return [
        { key: 'baseUrl', label: 'URL de Odoo', placeholder: 'https://miempresa.odoo.com', required: true },
        { key: 'databaseName', label: 'Base de datos', placeholder: 'miempresa-production', required: true },
        { key: 'username', label: 'Usuario (correo)', placeholder: 'admin@empresa.com', required: true },
        { key: 'password', label: 'Contraseña o API Key', placeholder: '', secret: true, required: true },
      ];
    case 'sap_s4hana':
      return [
        { key: 'baseUrl', label: 'URL del tenant S/4HANA', placeholder: 'https://mi-tenant.s4hana.ondemand.com', required: true },
        { key: 'clientId', label: 'Client ID (Communication User)', placeholder: 'sb-xsuaa-...', required: true },
        { key: 'clientSecret', label: 'Client Secret', placeholder: '', secret: true, required: true },
        { key: 'companyId', label: 'Company Code (opcional)', placeholder: '1000', hint: 'Filtra por código de sociedad SAP' },
        { key: 'tenantId', label: 'BTP Subdomain (opcional)', placeholder: 'mi-tenant', hint: 'Solo si usa XSUAA de BTP en lugar del S/4 nativo' },
      ];
    case 'oracle_fusion':
      return [
        { key: 'baseUrl', label: 'URL del pod Oracle', placeholder: 'https://mipod.oraclecloud.com', required: true },
        { key: 'clientId', label: 'Client ID (IDCS)', placeholder: 'oracle-client-id', required: true },
        { key: 'clientSecret', label: 'Client Secret', placeholder: '', secret: true, required: true },
        { key: 'tenantId', label: 'Dominio IDCS', placeholder: 'idcs-abc123.identity.oraclecloud.com', required: true },
        { key: 'companyId', label: 'Nombre del Ledger (opcional)', placeholder: 'Vision Operations', hint: 'Filtra las balanzas por ledger' },
        { key: 'apiKey', label: 'Índice segmento cuenta natural (opcional)', placeholder: '2', hint: 'Posición 0-based del segmento PUC en DetailAccountCombination (default 3)' },
      ];
    default: {
      // Exhaustiveness guard: TS valida que el switch cubra todos los ERPProvider.
      const _exhaustive: never = provider;
      void _exhaustive;
      return [];
    }
  }
}

// ─── Dialog ──────────────────────────────────────────────────────────────────

// Diálogo modal con trampa de foco, salida por Escape y foco devuelto al cerrar.
function Dialog({ title, onClose, footer, children }: { title: string; onClose: () => void; footer: ReactNode; children: ReactNode }) {
  const { t } = useLanguage();
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(dialogRef, true, onClose);

  return (
    <div
      data-lenis-prevent
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-full w-full max-w-lg flex-col rounded-md border border-n-400 bg-n-0 text-n-1000 shadow-e3"
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-5">
          <h2 id={titleId} className="font-heading text-xl">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.erp.close}
            className="-mt-1 -mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-n-700 hover:bg-n-100 hover:text-n-1000 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500"
          >
            <XIcon size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto px-6 py-5 text-sm">{children}</div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-n-200 px-6 py-4">{footer}</div>
      </div>
    </div>
  );
}

// ─── Connect ─────────────────────────────────────────────────────────────────

type ConnectFailure = 'session' | 'rejected' | 'notSaved' | 'other';

function ConnectModal({
  provider,
  onClose,
  onConnected,
}: {
  provider: Provider;
  onClose: () => void;
  /** Se espera a que la lista de la empresa ya muestre la conexión. */
  onConnected: () => Promise<void>;
}) {
  const { language } = useLanguage();
  const es = language === 'es';
  const [connecting, setConnecting] = useState(false);
  const [failure, setFailure] = useState<{ kind: ConnectFailure; detail: string } | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const idPrefix = useId();
  const formId = `${idPrefix}-form`;
  const fieldDefs = getFieldsForProvider(provider.id);
  const complete = fieldDefs.every((f) => !f.required || fields[f.key]?.trim());

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    setConnecting(true);
    setFailure(null);
    try {
      const response = await fetch('/api/erp/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: provider.id, credentials: fields }),
      });
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (quedoGuardada(response.ok, data)) {
        await onConnected();
        return;
      }
      const detail = data?.error ?? '';
      const kind: ConnectFailure = response.ok
        ? 'notSaved'
        : response.status === 401
          ? detail.startsWith('Connection failed')
            ? 'rejected'
            : 'session'
          : 'other';
      setFailure({ kind, detail });
    } catch {
      setFailure({ kind: 'other', detail: '' });
    } finally {
      setConnecting(false);
    }
  }

  const failureText: Record<ConnectFailure, ReactNode> = {
    session: (
      <>
        {es
          ? 'La conexión no se guardó porque no hay una sesión iniciada. '
          : 'The connection was not saved because you are not signed in. '}
        <TextLink href="/login">{es ? 'Iniciar sesión' : 'Sign in'}</TextLink>
      </>
    ),
    rejected: es
      ? `${provider.name} no aceptó estos datos. Revíselos y vuelva a intentar.`
      : `${provider.name} did not accept these details. Check them and try again.`,
    notSaved: es
      ? 'El servidor no confirmó que la conexión quedara guardada, así que no figura como conectada. Vuelva a intentar.'
      : 'The server did not confirm the connection was saved, so it is not listed as connected. Try again.',
    other: `${es ? 'La conexión no se guardó.' : 'The connection was not saved.'} ${
      failure?.detail || (es ? 'Revise los datos y vuelva a intentar.' : 'Check the details and try again.')
    }`,
  };

  return (
    <Dialog
      title={es ? `Conectar ${provider.name}` : `Connect ${provider.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{es ? 'Cancelar' : 'Cancel'}</Button>
          <Button type="submit" form={formId} loading={connecting} disabled={!complete}>
            {es ? 'Conectar' : 'Connect'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleConnect} className="space-y-4">
        <p className="leading-body text-n-700">
          {es
            ? `Se comprueba el acceso a ${provider.name} y la llave queda cifrada en el servidor. Este navegador no la guarda.`
            : `Access to ${provider.name} is checked and the key is stored encrypted on the server. This browser does not keep it.`}
        </p>
        {fieldDefs.map((field) => {
          const inputId = `${idPrefix}-${field.key}`;
          const hintId = field.hint ? `${inputId}-hint` : undefined;
          return (
            <div key={field.key}>
              <label htmlFor={inputId} className="mb-1 block text-xs font-medium text-n-700">{field.label}</label>
              <input
                id={inputId}
                type={field.secret ? 'password' : 'text'}
                autoComplete="off"
                value={fields[field.key] || ''}
                onChange={(e) => setFields((f) => ({ ...f, [field.key]: e.target.value }))}
                required={field.required}
                aria-describedby={hintId}
                className={controlClass}
                placeholder={field.placeholder}
              />
              {field.hint && <p id={hintId} className="mt-1 text-xs text-n-700">{field.hint}</p>}
            </div>
          );
        })}
        {failure && <Notice alert>{failureText[failure.kind]}</Notice>}
      </form>
    </Dialog>
  );
}

// ─── Disconnect ──────────────────────────────────────────────────────────────

function DisconnectModal({
  provider,
  connectionId,
  onClose,
  onDisconnected,
}: {
  provider: Provider;
  connectionId: string;
  onClose: () => void;
  onDisconnected: (outcome: 'done' | 'gone') => void;
}) {
  const { language } = useLanguage();
  const es = language === 'es';
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState<Exclude<DisconnectOutcome, 'done' | 'gone'> | null>(null);

  async function confirm() {
    setWorking(true);
    setFailure(null);
    const outcome = await disconnectErp(connectionId);
    setWorking(false);
    if (outcome === 'done' || outcome === 'gone') onDisconnected(outcome);
    else setFailure(outcome);
  }

  return (
    <Dialog
      title={es ? `Desconectar ${provider.name}` : `Disconnect ${provider.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{es ? 'Cancelar' : 'Cancel'}</Button>
          <Button variant="danger" onClick={() => void confirm()} loading={working}>
            {es ? 'Desconectar' : 'Disconnect'}
          </Button>
        </>
      }
    >
      <div className="space-y-3 leading-body">
        <p>
          {es
            ? `Se deja de traer información de ${provider.name} para toda la empresa, también desde otros equipos, y el asistente deja de consultarlo. La llave guardada en el servidor se borra.`
            : `Information from ${provider.name} stops coming in for the whole company, on other computers too, and the assistant stops consulting it. The key stored on the server is deleted.`}
        </p>
        <p>
          {es
            ? 'Lo ya registrado se conserva: asientos, balances e informes no cambian.'
            : 'What is already recorded is kept: journal entries, balances and reports do not change.'}
        </p>
        <p className="text-n-700">
          {es
            ? `Para volver a conectarlo tendrá que escribir los datos de acceso. Si además quiere anular la llave, hágalo en ${provider.name}.`
            : `To connect it again you will need to enter the access details. To void the key itself, do it in ${provider.name}.`}
        </p>
        {failure && (
          <Notice alert>
            {failure === 'session' ? (
              <>
                {es
                  ? 'No se desconectó porque no hay una sesión iniciada. '
                  : 'It was not disconnected because you are not signed in. '}
                <TextLink href="/login">{es ? 'Iniciar sesión' : 'Sign in'}</TextLink>
              </>
            ) : es ? (
              'No se pudo confirmar la desconexión. Vuelva a intentar en un momento.'
            ) : (
              'The disconnection could not be confirmed. Try again in a moment.'
            )}
          </Notice>
        )}
      </div>
    </Dialog>
  );
}

// ─── Read data ───────────────────────────────────────────────────────────────

// Clave de la UI → syncType de /api/erp/sync.
const SYNC_TYPE_BY_OPTION = {
  trialBalance: 'trial_balance',
  chartOfAccounts: 'chart_of_accounts',
  journalEntries: 'journal_entries',
  invoices: 'invoices',
  contacts: 'contacts',
} as const;
type SyncOption = keyof typeof SYNC_TYPE_BY_OPTION;

const SYNC_LABELS: Record<SyncOption, { es: string; en: string }> = {
  trialBalance: { es: 'Balance de prueba', en: 'Trial balance' },
  chartOfAccounts: { es: 'Plan de cuentas', en: 'Chart of accounts' },
  journalEntries: { es: 'Movimientos contables', en: 'Journal entries' },
  invoices: { es: 'Facturas', en: 'Invoices' },
  contacts: { es: 'Terceros', en: 'Third parties' },
};
const SYNC_OPTIONS = Object.keys(SYNC_TYPE_BY_OPTION) as SyncOption[];

interface SyncOutcome {
  recordCount: number;
  /** Motivo por el que el "balance" leído no es un balance de prueba completo. */
  trialBalanceNote: string | null;
}

function SyncModal({ provider, onClose, onSyncComplete }: { provider: Provider; onClose: () => void; onSyncComplete: () => void }) {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const [selected, setSelected] = useState<readonly SyncOption[]>(['trialBalance']);
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<SyncOutcome | null>(null);
  const [error, setError] = useState('');
  const yearId = useId();

  async function handleSync() {
    setSyncing(true);
    setError('');
    try {
      // Contrato de /api/erp/sync: el servidor resuelve la conexión de este
      // workspace; el navegador sólo dice qué leer.
      const syncTypes = SYNC_OPTIONS.filter((key) => selected.includes(key)).map((key) => SYNC_TYPE_BY_OPTION[key]);
      const response = await fetch('/api/erp/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: provider.id,
          syncTypes,
          period: String(year),
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '');

      const tb = data.data?.trialBalance;
      const trialBalanceNote = tb && tb.balanceStatus !== 'complete'
        ? (tb.balanceStatusReason as string | null) ??
          (es ? 'El ERP no entregó un balance de prueba completo.' : 'The ERP did not return a complete trial balance.')
        : null;
      setResult({ recordCount: data.recordCount ?? 0, trialBalanceNote });
      onSyncComplete();
    } catch (err) {
      const reason = err instanceof Error ? err.message : '';
      setError(es ? `No se leyeron los datos. ${reason}` : `The data was not read. ${reason}`);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <Dialog
      title={es ? `Leer datos de ${provider.name}` : `Read data from ${provider.name}`}
      onClose={onClose}
      footer={
        result ? (
          <Button onClick={onClose}>{t.erp.close}</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>{es ? 'Cancelar' : 'Cancel'}</Button>
            <Button onClick={() => void handleSync()} loading={syncing} disabled={selected.length === 0}>
              {es ? 'Leer datos' : 'Read data'}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div role="status" className="space-y-3 leading-body">
          <p className="font-semibold">
            {t.erp.recordsRead
              .replace('{n}', String(result.recordCount))
              .replace('{provider}', provider.name)}
          </p>
          {/* La lectura no se guarda ni alimenta reportes. */}
          <p className="text-n-700">{t.erp.notPersistedNote}</p>
          {result.trialBalanceNote && <Notice>{result.trialBalanceNote}</Notice>}
        </div>
      ) : (
        <div className="space-y-4">
          <fieldset>
            <legend className="mb-1 text-xs font-medium text-n-700">{es ? 'Qué leer' : 'What to read'}</legend>
            {SYNC_OPTIONS.map((key) => (
              <label key={key} className="flex min-h-9 cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={selected.includes(key)}
                  onChange={() =>
                    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
                  }
                  className="h-4 w-4 accent-gold-600"
                />
                {SYNC_LABELS[key][language]}
              </label>
            ))}
          </fieldset>
          <div>
            <label htmlFor={yearId} className="mb-1 block text-xs font-medium text-n-700">{es ? 'Año' : 'Year'}</label>
            <select id={yearId} value={year} onChange={(e) => setYear(Number(e.target.value))} className={controlClass}>
              {[0, 1, 2, 3].map((i) => (
                <option key={i} value={thisYear - i}>{thisYear - i}</option>
              ))}
            </select>
          </div>
          {error && <Notice alert>{error}</Notice>}
        </div>
      )}
    </Dialog>
  );
}

// ─── Format helpers ──────────────────────────────────────────────────────────

function formatDay(iso: string, language: 'es' | 'en'): string {
  return new Date(iso).toLocaleDateString(language === 'es' ? 'es-CO' : 'en-US', { dateStyle: 'medium' });
}

function formatReadDate(iso: string, language: 'es' | 'en'): string {
  return new Date(iso).toLocaleString(language === 'es' ? 'es-CO' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });
}

// ─── Table ───────────────────────────────────────────────────────────────────

type OpenDialog =
  | { kind: 'connect' | 'sync'; provider: Provider }
  | { kind: 'disconnect'; provider: Provider; connectionId: string };

export function ERPConnector() {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const { status, list: connections } = useErpConnections();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    void refreshErpConnections();
  }, []);

  const close = useCallback(() => setDialog(null), []);
  const open = (next: OpenDialog) => {
    setDone(null);
    setDialog(next);
  };

  const groups = [
    { title: es ? 'Colombianos' : 'Colombian', providers: COLOMBIAN_PROVIDERS },
    { title: es ? 'Internacionales' : 'International', providers: INTERNATIONAL_PROVIDERS },
  ];
  // Conectado por otra vía (API) y sin formulario aquí: también se ve y se quita.
  const others = connections.filter((c) => !LISTED.has(c.provider));
  if (others.length > 0) {
    groups.push({
      title: es ? 'Otros' : 'Other',
      providers: others.map((c) => provider(c.provider, [])),
    });
  }

  const statusOf = (connection: ErpConnection | undefined): ReactNode => {
    if (status === 'failed') return <span className="text-n-700">{es ? 'Sin confirmar' : 'Not confirmed'}</span>;
    if (connection) return <Badge variant="status" status="success">{es ? 'Conectado' : 'Connected'}</Badge>;
    if (status === 'loading') return <span className="text-n-700">{es ? 'Consultando' : 'Checking'}</span>;
    return <span className="text-n-700">{es ? 'Sin conectar' : 'Not connected'}</span>;
  };

  return (
    <>
      <div role="status">{done && <p className="mb-4 text-sm font-semibold text-n-1000">{done}</p>}</div>
      {status === 'failed' && (
        <div className="mb-4">
          <Notice
            alert
            action={
              <Button variant="secondary" onClick={() => void refreshErpConnections()}>
                {t.accounting.retry}
              </Button>
            }
          >
            {es
              ? 'No se pudo leer qué programas tiene conectados la empresa. Vuelva a cargar la lista; si sigue igual, inicie sesión de nuevo.'
              : 'We could not read which programs the company has connected. Reload the list; if it stays the same, sign in again.'}
          </Notice>
        </div>
      )}
      <TableScroll>
        <table className="tabla sm:min-w-[43rem]" aria-busy={status === 'loading'}>
          <caption className="sr-only">{es ? 'Programas contables' : 'Accounting software'}</caption>
          <thead>
            <tr>
              <th scope="col">{es ? 'Programa' : 'Software'}</th>
              <th scope="col" className="hidden sm:table-cell">{es ? 'Datos que entrega' : 'Data provided'}</th>
              <th scope="col">{es ? 'Estado' : 'Status'}</th>
              <th scope="col" className="hidden sm:table-cell">{t.erp.lastRead}</th>
              <th scope="col" className="cifra">{es ? 'Acciones' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <Fragment key={group.title}>
                <tr>
                  <th scope="rowgroup" colSpan={5} className="pt-5! font-semibold!">{group.title}</th>
                </tr>
                {group.providers.map((p) => {
                  const connection = connections.find((c) => c.provider === p.id);
                  return (
                    <tr key={p.id}>
                      <th scope="row">
                        <span className="block font-medium">{p.name}</span>
                        {connection && connection.companyName !== p.name ? (
                          <span className="block text-n-700">{connection.companyName}</span>
                        ) : null}
                      </th>
                      <td className="hidden max-w-72 text-n-700 sm:table-cell">{capabilityList(p, language)}</td>
                      <td>
                        {statusOf(connection)}
                        {connection?.connectedAt && status !== 'failed' && (
                          <span className="mt-1 block text-n-700">
                            {es ? 'Desde el' : 'Since'} {formatDay(connection.connectedAt, language)}
                          </span>
                        )}
                        {connection?.lastSync && (
                          <span className="mt-1 block text-n-700 sm:hidden">
                            {t.erp.lastRead} {formatReadDate(connection.lastSync, language)}
                          </span>
                        )}
                      </td>
                      <td className="hidden sm:table-cell">
                        {connection?.lastSync
                          ? formatReadDate(connection.lastSync, language)
                          : connection
                            ? es ? 'Ninguna en este navegador' : 'None in this browser'
                            : ''}
                      </td>
                      <td className="cifra">
                        {connection ? (
                          <span className="inline-flex flex-col gap-1">
                            <Button size="sm" variant="secondary" aria-label={es ? `Leer datos de ${p.name}` : `Read data from ${p.name}`} onClick={() => open({ kind: 'sync', provider: p })}>
                              {es ? 'Leer datos' : 'Read data'}
                            </Button>
                            {connection.id && (
                              <Button size="sm" variant="ghost" aria-label={es ? `Desconectar ${p.name}` : `Disconnect ${p.name}`} onClick={() => open({ kind: 'disconnect', provider: p, connectionId: connection.id as string })}>
                                {es ? 'Desconectar' : 'Disconnect'}
                              </Button>
                            )}
                          </span>
                        ) : (
                          <Button size="sm" variant="secondary" aria-label={es ? `Conectar ${p.name}` : `Connect ${p.name}`} onClick={() => open({ kind: 'connect', provider: p })}>
                            {es ? 'Conectar' : 'Connect'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </TableScroll>
      <p className="mt-4 max-w-[62ch] text-sm leading-body text-n-700">
        {es
          ? 'Son las conexiones de la empresa, hechas desde cualquier equipo. La última lectura es la de este navegador.'
          : 'These are the company’s connections, made from any computer. The last read is the one from this browser.'}
      </p>

      {dialog?.kind === 'connect' && (
        <ConnectModal
          provider={dialog.provider}
          onClose={close}
          onConnected={async () => {
            const p = dialog.provider;
            await refreshErpConnections({ force: true });
            setDone(es ? `${p.name} quedó conectado. Ya puede leer sus datos.` : `${p.name} is connected. You can now read its data.`);
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === 'sync' && (
        <SyncModal
          provider={dialog.provider}
          onClose={close}
          onSyncComplete={() => markErpRead(dialog.provider.id)}
        />
      )}
      {dialog?.kind === 'disconnect' && (
        <DisconnectModal
          provider={dialog.provider}
          connectionId={dialog.connectionId}
          onClose={close}
          onDisconnected={(outcome) => {
            const { name } = dialog.provider;
            setDone(
              outcome === 'done'
                ? es ? `${name} quedó desconectado. Lo ya registrado se conserva.` : `${name} is disconnected. What is already recorded is kept.`
                : es ? `${name} ya estaba desconectado.` : `${name} was already disconnected.`,
            );
            setDialog(null);
          }}
        />
      )}
    </>
  );
}
