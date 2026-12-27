'use client';

/** Anotar una venta o un gasto a mano: tipo, valor, detalle y fecha. */
import { useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { fechaBogota } from '@/data/calendars/vigencia';
import { formatPesosInteger } from '@/lib/format/cop';
import { enqueueEntry } from '@/lib/pyme/localDB';
import { sendEntry } from '@/lib/pyme/syncService';
import { CAMPO, ETIQUETA, Opciones, cop } from './ui';
import type { PymeEntryKind } from './types';

type Estado = 'enviando' | 'libro' | 'equipo' | 'sin_valor' | 'error' | null;

export function AnotarMovimiento({ bookId }: { bookId: string }) {
  const { language } = useLanguage();
  const es = language === 'es';
  const id = useId();
  const [kind, setKind] = useState<PymeEntryKind>('ingreso');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [entryDate, setEntryDate] = useState(() => fechaBogota());
  const [estado, setEstado] = useState<Estado>(null);
  const [guardado, setGuardado] = useState('');
  // Repetir los mismos datos tras un error usa el mismo id: si el primer envío
  // sí llegó, el servidor no lo registra dos veces.
  const intento = useRef<{ datos: string; id: string } | null>(null);

  const tipo = kind === 'ingreso' ? (es ? 'Venta' : 'Sale') : es ? 'Gasto' : 'Expense';

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (estado === 'enviando') return;
    const valor = Number(amount);
    if (!(valor > 0)) {
      setEstado('sin_valor');
      return;
    }
    const datos = { bookId, entryDate, description: description.trim() || tipo, kind, amount: valor };
    const clave = JSON.stringify(datos);
    if (intento.current?.datos !== clave) intento.current = { datos: clave, id: crypto.randomUUID() };
    const entry = { ...datos, id: intento.current.id };
    setEstado('enviando');
    const envio = navigator.onLine ? await sendEntry(entry) : 'stop';
    // Sin conexión o con el servidor caído, el dato queda en la cola del equipo.
    // Si el servidor lo rechazó, guardarlo en la cola no lo arregla.
    const destino: Estado =
      envio === 'saved'
        ? 'libro'
        : envio === 'rejected'
          ? 'error'
          : await enqueueEntry(entry).then(
              () => 'equipo' as const,
              () => 'error' as const,
            );
    if (destino !== 'error') {
      intento.current = null;
      setGuardado(`${tipo}, ${cop(valor, language)}`);
      setAmount('');
      setDescription('');
    }
    setEstado(destino);
  };

  return (
    <form onSubmit={guardar} noValidate className="max-w-md space-y-5">
      <Opciones
        ancho
        etiqueta={es ? 'Qué va a anotar' : 'What to record'}
        valor={kind}
        onChange={setKind}
        opciones={[
          { valor: 'ingreso', texto: es ? 'Venta' : 'Sale' },
          { valor: 'egreso', texto: es ? 'Gasto' : 'Expense' },
        ]}
      />
      <div>
        <label htmlFor={`${id}-valor`} className={ETIQUETA}>
          {es ? 'Valor' : 'Amount'}
        </label>
        <div className="relative">
          <span aria-hidden="true" className="absolute inset-y-0 left-3 flex items-center text-2xl text-n-600">$</span>
          <input
            id={`${id}-valor`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={amount && formatPesosInteger(Number(amount))}
            onChange={(e) => {
              setAmount(e.target.value.replace(/\D/g, '').slice(0, 12));
              setEstado(null);
            }}
            aria-invalid={estado === 'sin_valor' || undefined}
            aria-describedby={estado === 'sin_valor' ? `${id}-error` : undefined}
            className={`${CAMPO} h-14 pl-8 text-2xl tabular-nums`}
          />
        </div>
        {estado === 'sin_valor' && (
          <p id={`${id}-error`} role="alert" className="mt-1.5 text-md text-danger">
            {es ? 'Escriba el valor.' : 'Enter the amount.'}
          </p>
        )}
      </div>
      <div>
        <label htmlFor={`${id}-detalle`} className={ETIQUETA}>
          {es ? '¿Qué fue? (opcional)' : 'What was it? (optional)'}
        </label>
        <input
          id={`${id}-detalle`}
          type="text"
          maxLength={500}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={CAMPO}
        />
      </div>
      <div>
        <label htmlFor={`${id}-fecha`} className={ETIQUETA}>
          {es ? 'Fecha' : 'Date'}
        </label>
        <input
          id={`${id}-fecha`}
          type="date"
          required
          value={entryDate}
          onChange={(e) => setEntryDate(e.target.value || fechaBogota())}
          className={CAMPO}
        />
      </div>
      <Button type="submit" size="lg" className="w-full" loading={estado === 'enviando'}>
        {es ? 'Guardar' : 'Save'}
      </Button>
      <div role="status" className="text-md leading-normal text-n-1000">
        {estado === 'libro' && (es ? `Guardado en su libro: ${guardado}.` : `Saved in your book: ${guardado}.`)}
        {estado === 'equipo' &&
          (es
            ? `${guardado}: quedó en este equipo, todavía no en su libro. Se envía cuando haya conexión y esta página o «Mi negocio» estén abiertas.`
            : `${guardado}: kept on this device, not in your book yet. It is sent once you are online with this page or “My business” open.`)}
        {estado === 'error' && (
          <span className="text-danger">
            {es
              ? 'No se pudo guardar. Revise los datos y la conexión, e intente de nuevo.'
              : 'It could not be saved. Check the data and the connection, and try again.'}
          </span>
        )}
      </div>
    </form>
  );
}
