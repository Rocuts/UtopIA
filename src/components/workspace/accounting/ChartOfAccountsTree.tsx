'use client';

/**
 * ChartOfAccountsTree — plan de cuentas en tabla, plegable por niveles.
 *
 * El PUC tiene hasta 5 niveles (1, 11, 1105, 110505, 11050501); la sangría
 * marca el nivel. La búsqueda es local: con el catálogo ya cargado no hace
 * falta otra petición, y muestra las cuentas superiores de cada coincidencia.
 */

import { Fragment, useCallback, useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { CaretDownIcon, CaretRightIcon } from '@/components/ui/icons';
import { useLanguage } from '@/context/LanguageContext';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { cn } from '@/lib/utils';
import type { AccountType } from './account-type';
import { controlClass, Field, LoadingRows, Notice, TableScroll } from './ui';

interface FlatAccount {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  parentId: string | null;
  level: number;
  isPostable: boolean;
  active: boolean;
}

interface AccountNode extends FlatAccount {
  children: AccountNode[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function buildTree(flat: FlatAccount[]): AccountNode[] {
  const byId = new Map<string, AccountNode>();
  for (const a of flat) {
    byId.set(a.id, { ...a, children: [] });
  }
  const roots: AccountNode[] = [];
  // Stable sort by code so siblings appear in PUC numeric order.
  const sorted = [...flat].sort((a, b) => a.code.localeCompare(b.code, 'es'));
  for (const a of sorted) {
    const node = byId.get(a.id)!;
    if (a.parentId && byId.has(a.parentId)) {
      byId.get(a.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

function collectAncestors(
  flat: FlatAccount[],
  matchedIds: Set<string>,
): Set<string> {
  const byId = new Map(flat.map((a) => [a.id, a] as const));
  const out = new Set<string>();
  for (const id of matchedIds) {
    let cur = byId.get(id);
    while (cur && cur.parentId) {
      out.add(cur.parentId);
      cur = byId.get(cur.parentId);
    }
  }
  return out;
}

// ─── Component ───────────────────────────────────────────────────────────────

const NO_ACCOUNTS: FlatAccount[] = [];

async function fetchAccounts(signal: AbortSignal): Promise<FlatAccount[]> {
  const res = await fetch('/api/accounting/accounts', { signal });
  if (!res.ok) throw new Error('load_failed');
  const json = (await res.json()) as
    | { ok: true; accounts: FlatAccount[] }
    | { ok: false }
    | FlatAccount[];
  if (Array.isArray(json)) return json;
  return 'accounts' in json && Array.isArray(json.accounts) ? json.accounts : [];
}

export function ChartOfAccountsTree() {
  const { t, language } = useLanguage();
  const ac = t.accounting;
  const es = language === 'es';

  const [seeding, setSeeding] = useState(false);
  const [seedFailed, setSeedFailed] = useState(false);
  const [query, setQuery] = useState('');
  // `null` = el usuario aún no ha tocado el árbol: rige el nivel por defecto.
  const [userExpanded, setUserExpanded] = useState<Set<string> | null>(null);

  const { data, loading, error, reload } = useAsyncResource(fetchAccounts);
  const accounts = data ?? NO_ACCOUNTS;
  // Primer nivel abierto por defecto, para que se vea algo desde la carga.
  const topLevel = useMemo(
    () => new Set(accounts.filter((a) => a.level <= 1).map((a) => a.id)),
    [accounts],
  );
  const expanded = userExpanded ?? topLevel;

  const tree = useMemo(() => buildTree(accounts), [accounts]);

  // Filter logic: when there is a query, expand every ancestor of every match.
  const { matchedIds, ancestorIds } = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { matchedIds: null, ancestorIds: new Set<string>() };
    const matches = new Set<string>();
    for (const a of accounts) {
      if (
        a.code.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q)
      ) {
        matches.add(a.id);
      }
    }
    return {
      matchedIds: matches,
      ancestorIds: collectAncestors(accounts, matches),
    };
  }, [query, accounts]);

  const toggle = useCallback((id: string) => {
    setUserExpanded((prev) => {
      const next = new Set(prev ?? topLevel);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, [topLevel]);

  const handleSeed = useCallback(async () => {
    setSeeding(true);
    setSeedFailed(false);
    try {
      const res = await fetch('/api/accounting/accounts/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error('seed_failed');
      setUserExpanded(null);
      await reload();
    } catch {
      setSeedFailed(true);
    } finally {
      setSeeding(false);
    }
  }, [reload]);

  if (loading) return <LoadingRows label={ac.loading} />;

  if (error) {
    return (
      <Notice alert action={<Button variant="secondary" onClick={() => void reload()}>{ac.retry}</Button>}>
        {es
          ? 'No se pudo cargar el plan de cuentas. Revise la conexión y vuelva a intentar.'
          : 'The chart of accounts could not be loaded. Check your connection and try again.'}
      </Notice>
    );
  }

  if (accounts.length === 0) {
    return (
      <div className="max-w-2xl">
        <p className="text-md leading-body text-n-700">{ac.seedPucDesc}</p>
        <Button className="mt-4" onClick={handleSeed} loading={seeding}>
          {ac.seedPuc}
        </Button>
        {seedFailed && (
          <div className="mt-4">
            <Notice alert>{ac.seedPucError}</Notice>
          </div>
        )}
      </div>
    );
  }

  const renderRows = (nodes: AccountNode[], depth: number): ReactNode =>
    nodes.map((node) => {
      const isMatch = matchedIds?.has(node.id) ?? false;
      if (matchedIds && !isMatch && !ancestorIds.has(node.id)) return null;
      const hasChildren = node.children.length > 0;
      const isOpen = matchedIds !== null || expanded.has(node.id);
      const Caret = isOpen ? CaretDownIcon : CaretRightIcon;
      return (
        <Fragment key={node.id}>
          <tr className={cn(isMatch && 'activa')}>
            <td className="whitespace-nowrap">
              <span className="flex items-center" style={{ paddingLeft: depth * 16 }}>
                {hasChildren && !matchedIds ? (
                  <button
                    type="button"
                    onClick={() => toggle(node.id)}
                    aria-expanded={isOpen}
                    aria-label={es ? `Subcuentas de ${node.code}` : `Subaccounts of ${node.code}`}
                    className="-my-2 flex h-9 w-7 shrink-0 items-center justify-center rounded-xs text-n-700 hover:text-n-1000 focus-visible:outline-2 focus-visible:outline-gold-500"
                  >
                    <Caret size={16} aria-hidden="true" />
                  </button>
                ) : (
                  <span className="w-7 shrink-0" />
                )}
                {node.code}
              </span>
            </td>
            <th scope="row" className={cn(!node.isPostable && 'font-semibold!')}>{node.name}</th>
            <td className="text-n-700">{ac.type[node.type] ?? node.type}</td>
            <td className="text-n-700">{node.isPostable ? (es ? 'Sí' : 'Yes') : 'No'}</td>
          </tr>
          {hasChildren && isOpen && renderRows(node.children, depth + 1)}
        </Fragment>
      );
    });

  const allOpen = accounts.every((a) => a.isPostable || expanded.has(a.id));
  const num = (n: number) => n.toLocaleString(es ? 'es-CO' : 'en-US');

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field
          label={es ? 'Buscar por código o nombre' : 'Search by code or name'}
          htmlFor="puc-buscar"
          className="w-full sm:w-80"
        >
          <input
            id="puc-buscar"
            type="search"
            className={controlClass}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </Field>
        {matchedIds === null && (
          <Button
            variant="secondary"
            onClick={() => setUserExpanded(new Set(allOpen ? [] : accounts.map((a) => a.id)))}
          >
            {allOpen ? (es ? 'Contraer todo' : 'Collapse all') : es ? 'Desplegar todo' : 'Expand all'}
          </Button>
        )}
        <p role="status" className="pb-2.5 text-sm tabular-nums text-n-700">
          {matchedIds
            ? `${num(matchedIds.size)} ${es ? 'de' : 'of'} ${num(accounts.length)} ${es ? 'cuentas' : 'accounts'}`
            : `${num(accounts.length)} ${es ? 'cuentas' : 'accounts'}`}
        </p>
      </div>

      {matchedIds?.size === 0 ? (
        <p className="text-md text-n-700">
          {es ? `Ninguna cuenta coincide con «${query.trim()}».` : `No account matches “${query.trim()}”.`}
        </p>
      ) : (
        <TableScroll>
          <table className="tabla min-w-[36rem]">
            <thead>
              <tr>
                <th scope="col" className="w-56 pl-7!">{es ? 'Código' : 'Code'}</th>
                <th scope="col">{es ? 'Cuenta' : 'Account'}</th>
                <th scope="col" className="w-40">{es ? 'Clase' : 'Class'}</th>
                <th scope="col" className="w-44">{es ? 'Recibe movimientos' : 'Takes movements'}</th>
              </tr>
            </thead>
            <tbody>{renderRows(tree, 0)}</tbody>
          </table>
        </TableScroll>
      )}
    </>
  );
}
