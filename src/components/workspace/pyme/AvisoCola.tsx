'use client';

/** Lo anotado en este equipo que todavía no está en el libro. */
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import type { SyncStatus } from '@/hooks/pyme/useSyncStatus';
import { Aviso, cop, fechaCivil, type Idioma } from './ui';

/** Estado de la cola en palabras; `null` si no hay nada que decir. */
export function textoCola(
  { isOnline, readable, pending, syncing }: Pick<SyncStatus, 'isOnline' | 'readable' | 'pending' | 'syncing'>,
  idioma: Idioma,
): string | null {
  const es = idioma === 'es';
  if (readable === false) {
    return es
      ? 'No pudimos leer lo que está guardado en este equipo, así que no sabemos si falta algo por enviar.'
      : 'We could not read what is kept on this device, so we do not know whether anything is left to send.';
  }
  if (pending === 0) {
    if (isOnline) return null;
    return es
      ? 'Sin conexión. Puede anotar ventas y gastos: quedan en este equipo hasta que vuelva.'
      : 'Offline. You can record sales and expenses: they stay on this device until you are back online.';
  }
  const n = es
    ? `${pending} ${pending === 1 ? 'anotación' : 'anotaciones'}`
    : `${pending} ${pending === 1 ? 'entry' : 'entries'}`;
  if (syncing) return es ? `Enviando ${n} a su libro.` : `Sending ${n} to your book.`;
  if (!isOnline) {
    return es
      ? `Sin conexión. Tiene ${n} en este equipo, sin enviar a su libro.`
      : `Offline. You have ${n} on this device, not sent to your book.`;
  }
  return es
    ? `Tiene ${n} en este equipo, sin enviar a su libro. Lo intentamos de nuevo cada cinco minutos.`
    : `You have ${n} on this device, not sent to your book. We try again every five minutes.`;
}

export function AvisoCola(cola: SyncStatus) {
  const { language } = useLanguage();
  const es = language === 'es';
  const texto = textoCola(cola, language);
  const { rejected, isOnline, syncing, retry } = cola;
  if (!texto && rejected.length === 0) return null;

  return (
    <div className="mt-5 space-y-3">
      {texto && <Aviso rol="status">{texto}</Aviso>}
      {rejected.length > 0 && (
        <Aviso
          rol="alert"
          accion={
            <Button variant="secondary" disabled={!isOnline} loading={syncing} onClick={() => void retry()}>
              {es ? 'Intentar de nuevo' : 'Try again'}
            </Button>
          }
        >
          {es
            ? 'El servidor no aceptó estas anotaciones. No están en su libro; siguen guardadas en este equipo:'
            : 'The server did not accept these entries. They are not in your book; they are still on this device:'}
          <ul className="mt-2 space-y-1">
            {rejected.map((e) => (
              <li key={e.localId}>
                {fechaCivil(e.entryDate, language)}, {e.description}: {cop(e.amount, language)}
              </li>
            ))}
          </ul>
        </Aviso>
      )}
    </div>
  );
}
