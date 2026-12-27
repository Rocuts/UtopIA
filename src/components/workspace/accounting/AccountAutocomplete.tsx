'use client';

/**
 * AccountAutocomplete — busca una cuenta auxiliar por código o por nombre.
 * Sólo ofrece auxiliares (`?postable=1`), que son las que reciben movimientos.
 */

import { useLanguage } from '@/context/LanguageContext';
import type { AccountType } from './account-type';
import { RecordCombobox, type RecordComboboxProps } from './RecordCombobox';

export interface AccountSuggestion {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  isPostable: boolean;
  requiresThirdParty: boolean;
  requiresCostCenter: boolean;
}

export type AccountAutocompleteProps = Omit<
  RecordComboboxProps<AccountSuggestion>,
  'search' | 'label' | 'texts' | 'onCreate'
>;

async function searchAccounts(text: string): Promise<AccountSuggestion[]> {
  const params = new URLSearchParams({ postable: '1' });
  if (text) params.set('search', text);
  else params.set('limit', '15');
  const res = await fetch(`/api/accounting/accounts?${params.toString()}`);
  if (!res.ok) throw new Error('accounts_failed');
  const json = (await res.json()) as { accounts?: AccountSuggestion[] } | AccountSuggestion[];
  return Array.isArray(json) ? json : (json.accounts ?? []);
}

export function AccountAutocomplete(props: AccountAutocompleteProps) {
  const { t, language } = useLanguage();
  const es = language === 'es';
  return (
    <RecordCombobox
      {...props}
      search={searchAccounts}
      label={(a) => ({ code: a.code, name: a.name, note: t.accounting.type[a.type] ?? a.type })}
      texts={{
        clear: es ? 'Quitar cuenta' : 'Clear account',
        empty: es ? 'Ninguna cuenta auxiliar coincide.' : 'No postable account matches.',
        failed: es ? 'No se pudieron cargar las cuentas.' : 'Accounts could not be loaded.',
      }}
    />
  );
}
