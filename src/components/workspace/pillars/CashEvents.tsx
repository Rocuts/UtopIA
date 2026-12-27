'use client';

/**
 * CashEvents — salidas de caja previstas (una máquina, un préstamo, un
 * dividendo). Se restan de la caja en su mes en la proyección a 12 meses.
 */

import { useId, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/Button';
import { MoneyInput } from '@/components/workspace/areas/shared/MoneyInput';
import { useLanguage } from '@/context/LanguageContext';
import { formatCop } from '@/lib/charts/format';
import type { CapexEvent } from '@/lib/pillars/futuro-bars';

export interface CashEventsProps {
  events: CapexEvent[];
  onAdd: (event: Omit<CapexEvent, 'id'>) => void;
  onRemove: (id: string) => void;
}

const LABEL = 'text-sm font-medium text-n-1000';
export const FIELD =
  'h-10 w-full rounded-md border border-n-400 bg-n-0 px-3 text-sm text-n-1000 placeholder:text-n-500 focus:border-n-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-500';

export function CashEvents({ events, onAdd, onRemove }: CashEventsProps) {
  const { language } = useLanguage();
  const es = language === 'es';
  const id = useId();

  const [name, setName] = useState('');
  const [month, setMonth] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmedName = name.trim();
    const monthOffset = parseInt(month, 10);

    if (!trimmedName) {
      setError(es ? 'Escriba el nombre de la salida.' : 'Enter a name for the outflow.');
      return;
    }
    if (!Number.isInteger(monthOffset) || monthOffset < 1 || monthOffset > 12) {
      setError(es ? 'El mes debe estar entre 1 y 12.' : 'The month must be between 1 and 12.');
      return;
    }
    if (amount === null || amount <= 0) {
      setError(es ? 'Escriba un valor mayor que cero.' : 'Enter an amount greater than zero.');
      return;
    }

    onAdd({ name: trimmedName, monthOffset, amountCop: amount });
    setName('');
    setMonth('');
    setAmount(null);
    setError(null);
  }

  const total = events.reduce((sum, e) => sum + e.amountCop, 0);

  return (
    <div>
      <h4 className="text-md font-semibold text-n-1000">
        {es ? 'Salidas de caja previstas' : 'Planned cash outflows'}
      </h4>
      <p className="mt-1 max-w-2xl text-sm text-n-700">
        {es
          ? 'Compras, préstamos o dividendos que ya sabe que va a pagar. Se restan de los tres escenarios en su mes y quedan guardados en este navegador.'
          : 'Purchases, loans or dividends you already know you will pay. They are deducted from all three scenarios in their month and kept in this browser.'}
      </p>

      {events.length > 0 && (
        <table className="tabla mt-4 max-w-2xl">
          <thead>
            <tr>
              <th scope="col">{es ? 'Salida' : 'Outflow'}</th>
              <th scope="col" className="cifra">
                {es ? 'Mes' : 'Month'}
              </th>
              <th scope="col" className="cifra">
                {es ? 'Valor' : 'Amount'}
              </th>
              <th scope="col">
                <span className="sr-only">{es ? 'Acciones' : 'Actions'}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {events.map((ev) => (
              <tr key={ev.id}>
                <th scope="row" className="break-words">
                  {ev.name}
                </th>
                <td className="cifra">{ev.monthOffset}</td>
                <td className="cifra">{formatCop(ev.amountCop, language)}</td>
                <td className="cifra">
                  <button
                    type="button"
                    onClick={() => onRemove(ev.id)}
                    aria-label={es ? `Quitar ${ev.name}` : `Remove ${ev.name}`}
                    className="rounded-xs text-n-700 underline underline-offset-4 hover:text-n-1000 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500"
                  >
                    {es ? 'Quitar' : 'Remove'}
                  </button>
                </td>
              </tr>
            ))}
            <tr className="total">
              <th scope="row">Total</th>
              <td />
              <td className="cifra">
                {formatCop(total, language)}
              </td>
              <td />
            </tr>
          </tbody>
        </table>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="mt-4 grid max-w-2xl gap-4 sm:grid-cols-[1fr_6rem_11rem_auto] sm:items-end"
      >
        <div className="flex flex-col gap-1.5">
          <label className={LABEL} htmlFor={`${id}-name`}>
            {es ? 'Nombre' : 'Name'}
          </label>
          <input
            id={`${id}-name`}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder={es ? 'Compra de maquinaria' : 'Equipment purchase'}
            className={FIELD}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={LABEL} htmlFor={`${id}-month`}>
            {es ? 'Mes, 1 a 12' : 'Month, 1–12'}
          </label>
          <input
            id={`${id}-month`}
            type="number"
            min={1}
            max={12}
            step={1}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className={FIELD}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={LABEL} htmlFor={`${id}-amount`}>
            {es ? 'Valor en pesos' : 'Amount in COP'}
          </label>
          <MoneyInput
            id={`${id}-amount`}
            value={amount}
            onChange={setAmount}
            placeholder={es ? '1.200.000' : '1,200,000'}
          />
        </div>
        <Button type="submit" variant="secondary">
          {es ? 'Agregar' : 'Add'}
        </Button>
        {error && (
          <p role="alert" className="text-sm text-danger sm:col-span-full">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}
