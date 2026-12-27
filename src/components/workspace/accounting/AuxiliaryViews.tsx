'use client';

/** Pantallas de Terceros y de Centros de costo: buscar, crear, corregir y desactivar. */

import { useCallback, useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/design-system/components/Toast';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { displayIdentity } from '@/lib/accounting/auxiliaries/identity';
import {
  auxiliaryMessage,
  listCostCenters,
  listThirdParties,
  saveCostCenter,
  saveThirdParty,
  SaveError,
  type AuxiliaryListing,
  type AuxiliaryQuery,
  type CostCenter,
  type ThirdParty,
} from './auxiliaries';
import { CostCenterDialog, ThirdPartyDialog } from './AuxiliaryDialogs';
import { controlClass, Field, LoadingRows, Notice, Page, TableScroll } from './ui';

const DEBOUNCE_MS = 200;

interface AuxiliaryViewProps<T> {
  title: string;
  subtitle: string;
  createLabel: string;
  searchLabel: string;
  emptyText: string;
  columns: string[];
  cells: (record: T) => ReactNode[];
  nameOf: (record: T) => string;
  list: (q: AuxiliaryQuery) => Promise<AuxiliaryListing<T>>;
  setActive: (record: T, active: boolean) => Promise<T>;
  dialog: (props: { open: boolean; record: T | null; onClose: () => void; onSaved: (r: T) => void }) => ReactNode;
}

function AuxiliaryView<T extends { id: string; active: boolean }>({
  title,
  subtitle,
  createLabel,
  searchLabel,
  emptyText,
  columns,
  cells,
  nameOf,
  list,
  setActive,
  dialog,
}: AuxiliaryViewProps<T>) {
  const { t, language } = useLanguage();
  const es = language === 'es';
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<{ record: T | null } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(
    async (signal: AbortSignal) => {
      await new Promise((r) => setTimeout(r, DEBOUNCE_MS));
      signal.throwIfAborted();
      return list({ search: search.trim(), includeInactive: showInactive, signal });
    },
    [list, search, showInactive],
  );
  const { data, loading, error, reload } = useAsyncResource(load);
  const rows = data?.rows ?? [];
  const filtering = search.trim() !== '';

  async function toggle(record: T) {
    setBusyId(record.id);
    try {
      await setActive(record, !record.active);
      toast(
        'success',
        record.active
          ? es ? `${nameOf(record)} quedó inactivo` : `${nameOf(record)} is now inactive`
          : es ? `${nameOf(record)} quedó activo` : `${nameOf(record)} is now active`,
      );
      await reload({ silent: true });
    } catch (err) {
      toast('error', auxiliaryMessage(err instanceof SaveError ? err.code : 'unknown', language), 6000);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Page
      title={title}
      subtitle={subtitle}
      actions={<Button onClick={() => setEditing({ record: null })}>{createLabel}</Button>}
    >
      <div className="mb-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        <Field label={searchLabel} htmlFor="auxiliares-buscar" className="w-full max-w-sm">
          <input
            id="auxiliares-buscar"
            type="search"
            className={controlClass}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Field>
        <label className="flex min-h-10 items-center gap-2 text-sm text-n-1000">
          <input
            type="checkbox"
            className="h-4 w-4 accent-n-900"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
          />
          {es ? 'Mostrar inactivos' : 'Show inactive'}
        </label>
      </div>

      {error ? (
        <Notice
          alert
          action={<Button variant="secondary" onClick={() => void reload()}>{t.accounting.retry}</Button>}
        >
          {es
            ? 'No se pudo cargar la lista. Revise la conexión y vuelva a intentar.'
            : 'The list could not be loaded. Check your connection and try again.'}
        </Notice>
      ) : loading && !data ? (
        <LoadingRows label={t.accounting.loading} />
      ) : rows.length === 0 ? (
        <p className="max-w-2xl text-md leading-body text-n-700">
          {filtering ? (es ? 'Nada coincide con esa búsqueda.' : 'Nothing matches that search.') : emptyText}
        </p>
      ) : (
        <>
          <TableScroll>
            <table className="tabla min-w-[40rem]" aria-busy={loading}>
              <thead>
                <tr>
                  {columns.map((c) => <th key={c} scope="col">{c}</th>)}
                  <th scope="col"><span className="sr-only">{es ? 'Acciones' : 'Actions'}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    {cells(r).map((c, i) => (
                      <td key={columns[i]} className={i === 0 ? 'whitespace-nowrap tabular-nums' : undefined}>
                        {c}
                        {i === 1 && !r.active && (
                          <span className="ml-2">
                            <Badge variant="status" status="neutral">{es ? 'Inactivo' : 'Inactive'}</Badge>
                          </span>
                        )}
                      </td>
                    ))}
                    <td className="w-px whitespace-nowrap text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`${es ? 'Corregir' : 'Edit'} ${nameOf(r)}`}
                        onClick={() => setEditing({ record: r })}
                      >
                        {es ? 'Corregir' : 'Edit'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={busyId === r.id}
                        aria-label={`${r.active ? (es ? 'Desactivar' : 'Deactivate') : es ? 'Activar' : 'Activate'} ${nameOf(r)}`}
                        onClick={() => void toggle(r)}
                      >
                        {r.active ? (es ? 'Desactivar' : 'Deactivate') : es ? 'Activar' : 'Activate'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          {data?.truncated && (
            <p role="status" className="mt-3 text-sm text-n-700">
              {es
                ? `Se muestran los primeros ${rows.length}. Busque para encontrar los demás.`
                : `Showing the first ${rows.length}. Search to find the rest.`}
            </p>
          )}
        </>
      )}

      {dialog({
        open: editing !== null,
        record: editing?.record ?? null,
        onClose: () => setEditing(null),
        onSaved: (r) => {
          setEditing(null);
          toast('success', es ? `${nameOf(r)} quedó guardado` : `${nameOf(r)} was saved`);
          void reload({ silent: true });
        },
      })}
    </Page>
  );
}

export function ThirdPartiesView() {
  const es = useLanguage().language === 'es';
  const roles = (p: ThirdParty) =>
    [
      p.isCustomer && (es ? 'Cliente' : 'Customer'),
      p.isSupplier && (es ? 'Proveedor' : 'Supplier'),
      p.isEmployee && (es ? 'Empleado' : 'Employee'),
    ]
      .filter(Boolean)
      .join(', ');
  return (
    <AuxiliaryView<ThirdParty>
      title={es ? 'Terceros' : 'Third parties'}
      subtitle={
        es
          ? 'Clientes, proveedores, empleados y bancos con los que se registran los asientos.'
          : 'Customers, suppliers, employees and banks that journal entries refer to.'
      }
      createLabel={es ? 'Nuevo tercero' : 'New third party'}
      searchLabel={es ? 'Buscar por documento o nombre' : 'Search by ID or name'}
      emptyText={
        es
          ? 'Aún no hay terceros. Cuentas como bancos, clientes, proveedores y retenciones piden uno en cada movimiento. También puede crearlos mientras registra un asiento.'
          : 'No third parties yet. Accounts such as banks, customers, suppliers and withholdings need one on every movement. You can also create them while recording an entry.'
      }
      columns={es ? ['Documento', 'Nombre', 'Relación', 'Municipio'] : ['ID', 'Name', 'Relationship', 'City']}
      cells={(p) => [
        `${p.identificationType} ${displayIdentity(p)}`,
        <span key="n" className="text-n-1000">{p.legalName}</span>,
        roles(p),
        p.city ?? '',
      ]}
      nameOf={(p) => p.legalName}
      list={listThirdParties}
      setActive={(p, active) => saveThirdParty(p.id, { active })}
      dialog={(props) => <ThirdPartyDialog {...props} />}
    />
  );
}

export function CostCentersView() {
  const es = useLanguage().language === 'es';
  return (
    <AuxiliaryView<CostCenter>
      title={es ? 'Centros de costo' : 'Cost centers'}
      subtitle={
        es
          ? 'Sedes, áreas o proyectos a los que se cargan los ingresos y los gastos.'
          : 'Locations, departments or projects that revenue and expenses are assigned to.'
      }
      createLabel={es ? 'Nuevo centro de costo' : 'New cost center'}
      searchLabel={es ? 'Buscar por código o nombre' : 'Search by code or name'}
      emptyText={
        es
          ? 'Aún no hay centros de costo. Las cuentas de ventas, nómina y gastos piden uno. Si su empresa no los separa, basta con crear uno solo, por ejemplo ADM, Administración.'
          : 'No cost centers yet. Sales, payroll and expense accounts need one. If your company does not split them, one is enough, for example ADM, Administration.'
      }
      columns={es ? ['Código', 'Nombre'] : ['Code', 'Name']}
      cells={(c) => [c.code, <span key="n" className="text-n-1000">{c.name}</span>]}
      nameOf={(c) => c.name}
      list={listCostCenters}
      setActive={(c, active) => saveCostCenter(c.id, { active })}
      dialog={(props) => <CostCenterDialog {...props} />}
    />
  );
}
