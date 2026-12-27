'use client';

/**
 * Recordatorios del navegador para vencimientos a 15 días o menos. No hay
 * servidor de avisos: salen una vez al día y sólo con la aplicación abierta.
 */
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { fechaBogota } from '@/data/calendars/vigencia';
import type { PymeDeadlineItem } from '@/components/workspace/pyme/usePymeData';
import { faltan } from '@/components/workspace/pyme/ui';

const ULTIMO_AVISO = 'pyme_notif_ultimo';

function notificar(title: string, body: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body, icon: '/favicon.ico' });
  } catch {
    // Chrome en Android sólo admite avisos desde un service worker.
  }
}

export function PymeNotificationsBanner({ deadlines }: { deadlines: PymeDeadlineItem[] }) {
  const { language } = useLanguage();
  const es = language === 'es';
  // `null` hasta montar: el servidor no conoce el permiso.
  const [permiso, setPermiso] = useState<NotificationPermission | null>(null);

  useEffect(() => {
    if (typeof Notification === 'undefined') return;
    const id = requestAnimationFrame(() => setPermiso(Notification.permission));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (permiso !== 'granted') return;
    const urgentes = deadlines.filter((d) => d.daysUntil >= 0 && d.daysUntil <= 15);
    if (urgentes.length === 0) return;
    const avisar = () => {
      const hoy = fechaBogota();
      try {
        if (localStorage.getItem(ULTIMO_AVISO) === hoy) return;
        localStorage.setItem(ULTIMO_AVISO, hoy);
      } catch {
        return;
      }
      for (const d of urgentes) {
        notificar(`${d.obligation}: ${faltan(d.daysUntil, language).toLowerCase()}`, d.period);
      }
    };
    avisar();
    const t = setInterval(avisar, 60 * 60 * 1000);
    return () => clearInterval(t);
  }, [permiso, deadlines, language]);

  if (permiso === null) return null;

  return (
    <section aria-labelledby="recordatorios" className="border-t border-n-200 pt-5">
      <h2 id="recordatorios" className="text-md font-semibold text-n-1000">
        {es ? 'Recordatorios' : 'Reminders'}
      </h2>
      <p className="mt-1">
        {permiso === 'denied'
          ? es
            ? 'Están bloqueados. Actívelos en los ajustes del navegador.'
            : 'They are blocked. Turn them on in the browser settings.'
          : permiso === 'granted'
            ? es
              ? 'Están activos: con la aplicación abierta, le avisamos una vez al día lo que vence en 15 días o menos.'
              : 'They are on: while the app is open, we remind you once a day of what is due within 15 days.'
            : es
              ? 'Con la aplicación abierta, le avisamos una vez al día lo que vence en 15 días o menos.'
              : 'While the app is open, we can remind you once a day of what is due within 15 days.'}
      </p>
      {permiso === 'default' && (
        <Button
          variant="secondary"
          className="mt-3"
          onClick={async () => setPermiso(await Notification.requestPermission())}
        >
          {es ? 'Activar recordatorios' : 'Turn on reminders'}
        </Button>
      )}
      {permiso === 'granted' && (
        <Button
          variant="secondary"
          className="mt-3"
          onClick={() =>
            notificar(
              es ? 'Recordatorio de prueba' : 'Test reminder',
              es ? 'Los recordatorios de vencimientos funcionan.' : 'Due date reminders are working.',
            )
          }
        >
          {es ? 'Probar' : 'Test'}
        </Button>
      )}
    </section>
  );
}
