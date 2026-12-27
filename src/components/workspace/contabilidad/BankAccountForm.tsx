'use client';

/**
 * BankAccountForm — alta de una cuenta bancaria ligada a su cuenta contable.
 * `accountId` es el id de `chart_of_accounts`; se elige buscando la cuenta.
 */

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';
import { AccountAutocomplete, type AccountSuggestion } from '../accounting/AccountAutocomplete';
import { controlClass, Field, Notice } from '../accounting/ui';

export interface BankAccountFormData {
  accountId: string;
  bankName: string;
  accountNumber: string;
  accountKind: 'savings' | 'checking' | 'fiduciary' | 'other';
  holderName?: string;
  currency: string;
}

interface Props {
  onSave: (data: BankAccountFormData) => Promise<void>;
  onCancel: () => void;
}

const BANKS_CO = [
  'Bancolombia',
  'Banco de Bogotá',
  'Davivienda',
  'BBVA Colombia',
  'Banco Popular',
  'Banco Caja Social',
  'Banco AV Villas',
  'Bancoomeva',
  'Nequi',
  'Daviplata',
  'Otro',
];

const labelClass = 'mb-1 block text-xs font-medium text-n-700';

export function BankAccountForm({ onSave, onCancel }: Props) {
  const { language } = useLanguage();
  const es = language === 'es';

  const [account, setAccount] = useState<AccountSuggestion | null>(null);
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountKind, setAccountKind] = useState<BankAccountFormData['accountKind']>('savings');
  const [holderName, setHolderName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!account) {
      setError(es ? 'Elija la cuenta contable del banco.' : 'Choose the bank’s ledger account.');
      return;
    }
    if (!bankName.trim()) {
      setError(es ? 'Escriba el nombre del banco.' : 'Enter the bank name.');
      return;
    }
    if (!accountNumber.trim()) {
      setError(es ? 'Escriba el número de cuenta.' : 'Enter the account number.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        accountId: account.id,
        bankName: bankName.trim(),
        accountNumber: accountNumber.trim(),
        accountKind,
        holderName: holderName.trim() || undefined,
        currency: 'COP',
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : '';
      setError(es ? `No se pudo guardar la cuenta. ${reason}` : `The account could not be saved. ${reason}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid max-w-3xl gap-4 sm:grid-cols-2">
      <Field
        label={es ? 'Cuenta contable' : 'Ledger account'}
        htmlFor="bank-form-account-id"
        hint={es ? 'La auxiliar del banco, normalmente en 1110 o 1120.' : 'The bank’s postable account, usually under 1110 or 1120.'}
        className="sm:col-span-2"
      >
        <AccountAutocomplete
          id="bank-form-account-id"
          value={account}
          onSelect={setAccount}
          placeholder={es ? 'Código o nombre' : 'Code or name'}
        />
      </Field>
      <div>
        <label htmlFor="bank-form-bank-name" className={labelClass}>{es ? 'Banco' : 'Bank'}</label>
        <input
          id="bank-form-bank-name"
          type="text"
          list="banks-co"
          value={bankName}
          onChange={(e) => setBankName(e.target.value)}
          className={controlClass}
          required
        />
        <datalist id="banks-co">
          {BANKS_CO.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_8.5rem] gap-3">
        <div>
          <label htmlFor="bank-form-account-number" className={labelClass}>{es ? 'Número de cuenta' : 'Account number'}</label>
          <input
            id="bank-form-account-number"
            type="text"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            className={cn(controlClass, 'tabular-nums')}
            required
          />
        </div>
        <div>
          <label htmlFor="bank-form-account-kind" className={labelClass}>{es ? 'Tipo' : 'Type'}</label>
          <select
            id="bank-form-account-kind"
            value={accountKind}
            onChange={(e) => setAccountKind(e.target.value as BankAccountFormData['accountKind'])}
            className={controlClass}
          >
            <option value="savings">{es ? 'Ahorros' : 'Savings'}</option>
            <option value="checking">{es ? 'Corriente' : 'Checking'}</option>
            <option value="fiduciary">{es ? 'Fiduciaria' : 'Fiduciary'}</option>
            <option value="other">{es ? 'Otro' : 'Other'}</option>
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="bank-form-holder-name" className={labelClass}>{es ? 'Titular (opcional)' : 'Holder (optional)'}</label>
        <input
          id="bank-form-holder-name"
          type="text"
          value={holderName}
          onChange={(e) => setHolderName(e.target.value)}
          className={controlClass}
        />
      </div>

      {error && (
        <div className="sm:col-span-2">
          <Notice alert>{error}</Notice>
        </div>
      )}

      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" loading={saving}>{es ? 'Guardar cuenta' : 'Save account'}</Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
          {es ? 'Cancelar' : 'Cancel'}
        </Button>
      </div>
    </form>
  );
}
