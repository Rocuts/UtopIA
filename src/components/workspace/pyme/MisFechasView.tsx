'use client';

/**
 * Fechas de pago (/workspace/pyme/fechas): vencimientos de
 * GET /api/calendar/verified agrupados por obligación y período.
 *
 * El calendario publica una fecha por dígito de NIT: sin NIT se muestra el
 * rango. No hay registro de pagos, así que no se dice qué está «cumplido».
 */
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLanguage } from '@/context/LanguageContext';
import { PymeSubpageShell } from '@/components/workspace/pyme/PymeSubpageShell';
import { usePymeDeadlines } from '@/components/workspace/pyme/usePymeData';
import { PymeNotificationsBanner } from '@/components/workspace/pyme/PymeNotificationsBanner';
import { Cargando, TablaVencimientos } from '@/components/workspace/pyme/ui';

const PRIMERAS = 6;

export function MisFechasView() {
  const { language } = useLanguage();
  const es = language === 'es';
  const { upcoming, pastCount, loading } = usePymeDeadlines();
  const [todas, setTodas] = useState(false);

  const urgentes = upcoming.filter((d) => d.daysUntil <= 15);
  const proximas = upcoming.filter((d) => d.daysUntil > 15 && d.daysUntil <= 45);
  const despues = upcoming.filter((d) => d.daysUntil > 45);
  const grupos = [
    { titulo: es ? 'En los próximos 15 días' : 'In the next 15 days', filas: urgentes },
    { titulo: es ? 'En los próximos 45 días' : 'In the next 45 days', filas: proximas },
    { titulo: es ? 'Más adelante' : 'Later', filas: todas ? despues : despues.slice(0, PRIMERAS) },
  ].filter((g) => g.filas.length > 0);

  const resumen = loading
    ? es ? 'Buscando los vencimientos.' : 'Looking up due dates.'
    : upcoming.length === 0
      ? es
        ? 'No pudimos cargar el calendario de la DIAN. Intente de nuevo en unos minutos.'
        : 'We could not load the DIAN calendar. Try again in a few minutes.'
      : urgentes.length === 0
        ? es ? 'Nada vence en los próximos 15 días.' : 'Nothing is due in the next 15 days.'
        : es
          ? `${urgentes.length} ${urgentes.length === 1 ? 'obligación vence' : 'obligaciones vencen'} en los próximos 15 días.`
          : `${urgentes.length} ${urgentes.length === 1 ? 'obligation is' : 'obligations are'} due in the next 15 days.`;

  return (
    <PymeSubpageShell>
      <SectionHeader titleAs="h1" title={es ? 'Fechas de pago' : 'Due dates'} subtitle={<span role="status">{resumen}</span>} />
      <div className="mt-8 grid gap-x-14 gap-y-12 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-9">
          {loading && <Cargando filas={6} />}
          {grupos.map((g) => (
            <section key={g.titulo}>
              <h2 className="font-heading text-xl text-n-1000">{g.titulo}</h2>
              <TablaVencimientos filas={g.filas} idioma={language} conBaseLegal />
            </section>
          ))}
          {!todas && despues.length > PRIMERAS && (
            <Button variant="secondary" size="lg" onClick={() => setTodas(true)}>
              {es ? `Ver ${despues.length - PRIMERAS} fechas más` : `See ${despues.length - PRIMERAS} more dates`}
            </Button>
          )}
        </div>

        <aside className="space-y-6 self-start text-md leading-normal text-n-700 xl:border-l xl:border-n-200 xl:pl-8">
          <p>
            {es
              ? 'El día exacto depende del último dígito de su NIT. Son fechas según las reglas de plazos de la DIAN; confírmelas en dian.gov.co. Algunas obligaciones pueden no aplicarle: pregúntele a su contador.'
              : 'The exact day depends on the last digit of your tax ID. Dates follow the DIAN deadline rules; confirm them at dian.gov.co. Some obligations may not apply to you: ask your accountant.'}
          </p>
          <p>
            {es ? (
              <>
                Si paga tarde, le cobran un <b className="text-n-1000">5% de más por cada mes</b> de retraso, más
                intereses (Art. 641 E.T.).
              </>
            ) : (
              <>
                If you pay late you are charged <b className="text-n-1000">5% extra for each month</b> of delay, plus
                interest (Art. 641 Tax Code).
              </>
            )}
          </p>
          {pastCount > 0 && (
            <p>
              {es
                ? `${pastCount} ${pastCount === 1 ? 'vencimiento ya pasó' : 'vencimientos ya pasaron'} este año. Aquí no se registra si los pagó.`
                : `${pastCount} ${pastCount === 1 ? 'due date has' : 'due dates have'} passed this year. We do not track whether you paid them.`}
            </p>
          )}
          <PymeNotificationsBanner deadlines={upcoming} />
        </aside>
      </div>
    </PymeSubpageShell>
  );
}
