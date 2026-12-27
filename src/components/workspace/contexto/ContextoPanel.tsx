'use client';

// Datos de la empresa: lista, filtra, registra, edita y revoca hechos.
// Comparte el handler de mutación con el chat vía las Server Actions.

import { useCallback, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import type { FactDTO } from '@/lib/facts/dto';
import type { FactFormState } from '@/lib/facts/panel-helpers';
import { buildRegistrarInput, factToFormState, pesosToCentavosStrict, versionHistoryFor } from '@/lib/facts/panel-helpers';
import { registerManualFactAction, revokeFactAction } from '@/lib/facts/actions/contexto-actions';
import { controlClass, Field, Notice, Page, TableScroll } from '../accounting/ui';
import { FactForm } from './FactForm';
import { FactRow } from './FactRow';

const EMPTY_FORM: FactFormState = {
  kind: 'narrative', title: '', body: '', fiscalPeriod: '', montoPesos: '', articulo: '257',
};

type KindFilter = 'all' | 'narrative' | 'donation';

export function ContextoPanel({ facts, loadFailed = false }: { facts: FactDTO[]; loadFailed?: boolean }) {
  const { language } = useLanguage();
  const router = useRouter();
  const t = (es: string, en: string) => (language === 'es' ? es : en);

  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [periodFilter, setPeriodFilter] = useState<string>('all');
  const [onlyActive, setOnlyActive] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [formInitial, setFormInitial] = useState<FactFormState>(EMPTY_FORM);
  // Remonta FactForm al cambiar de destino (registrar vs editar A vs editar B):
  // FactForm siembra su estado interno con `initial` SOLO en el mount.
  const [editKey, setEditKey] = useState('new');
  const [formError, setFormError] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const periods = useMemo(() => {
    const set = new Set<string>();
    for (const f of facts) if (f.fiscalPeriod) set.add(f.fiscalPeriod);
    return [...set].sort().reverse();
  }, [facts]);

  const visible = useMemo(() => {
    return facts.filter((f) => {
      if (onlyActive && f.status !== 'active') return false;
      if (kindFilter !== 'all' && f.kind !== kindFilter) return false;
      if (periodFilter !== 'all' && f.fiscalPeriod !== periodFilter) return false;
      return true;
    });
  }, [facts, onlyActive, kindFilter, periodFilter]);

  const openForm = useCallback((key: string, initial: FactFormState) => {
    setFormInitial(initial);
    setEditKey(key);
    setFormError(null);
    setFormOpen(true);
  }, []);

  const submit = useCallback(
    (form: FactFormState) => {
      setFormError(null);
      if (form.kind === 'donation') {
        // Formato es-CO: punto de miles, coma decimal. Un texto no interpretable
        // bloquea el envío con su propio mensaje en vez de convertirse en 0 o ×100.
        const centavos = pesosToCentavosStrict(form.montoPesos);
        if (centavos === null) {
          setFormError(
            language === 'es'
              ? 'El monto no se puede leer. Escríbalo, por ejemplo, 1.500.000 o 1.500.000,50.'
              : 'The amount cannot be read. Write it as 1.500.000 or 1.500.000,50.',
          );
          return;
        }
        if (BigInt(centavos) <= BigInt(0)) {
          setFormError(
            language === 'es'
              ? 'El monto de la donación debe ser mayor a cero.'
              : 'Donation amount must be greater than zero.',
          );
          return;
        }
      }
      startTransition(async () => {
        const res = await registerManualFactAction(
          buildRegistrarInput(form),
          editKey === 'new' ? null : editKey,
        );
        if (res.ok) {
          setFormOpen(false);
          router.refresh();
        } else {
          setFormError(res.message);
        }
      });
    },
    [router, language, editKey],
  );

  const revoke = useCallback(
    (fact: FactDTO) => {
      setRevokeError(null);
      startTransition(async () => {
        const res = await revokeFactAction(fact.id);
        if (res.ok) router.refresh();
        else setRevokeError(res.message);
      });
    },
    [router],
  );

  const registerButton = (
    <Button onClick={() => openForm('new', EMPTY_FORM)}>{t('Registrar dato', 'Add fact')}</Button>
  );

  return (
    <Page
      title={t('Datos de la empresa', 'Company facts')}
      subtitle={t(
        'Lo que los informes deben tener en cuenta de su negocio. Al editar se guarda una versión nueva y al revocar el dato queda en el historial: nada se borra.',
        'What reports must take into account about your business. Editing saves a new version and a revoked fact stays in the history: nothing is erased.',
      )}
      actions={!formOpen && facts.length > 0 ? registerButton : undefined}
    >
      {formOpen && (
        <section aria-labelledby="fact-form-title" className="mb-10 border-y border-n-200 py-6">
          <h2 id="fact-form-title" className="mb-4 font-heading text-xl text-n-1000">
            {editKey === 'new' ? t('Registrar un dato', 'Add a fact') : t('Editar el dato', 'Edit the fact')}
          </h2>
          <FactForm
            key={editKey}
            initial={formInitial}
            submitting={pending}
            error={formError}
            language={language}
            isEdit={editKey !== 'new'}
            onSubmit={submit}
            onCancel={() => setFormOpen(false)}
          />
        </section>
      )}

      {loadFailed ? (
        <Notice
          alert
          action={<Button variant="secondary" onClick={() => router.refresh()}>{t('Volver a cargar', 'Reload')}</Button>}
        >
          {t(
            'No se pudieron leer los datos registrados. Vuelva a cargar; si sigue igual, el servidor no tiene conexión con la base de datos.',
            'The recorded facts could not be read. Reload; if it persists, the server has no connection to the database.',
          )}
        </Notice>
      ) : facts.length === 0 ? (
        !formOpen && (
          <div className="max-w-2xl">
            <p className="text-md leading-body text-n-700">
              {t(
                'Todavía no hay ninguno. Registre, por ejemplo, una donación del año o un hecho que cambie la lectura de los estados financieros. También puede contárselo al asistente.',
                'There are none yet. Record, for example, a donation made this year or an event that changes how the financial statements read. You can also tell the assistant.',
              )}
            </p>
            <div className="mt-4">{registerButton}</div>
          </div>
        )
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <Field label={t('Tipo', 'Kind')} htmlFor="facts-kind" className="w-full sm:w-44">
              <select id="facts-kind" className={controlClass} value={kindFilter} onChange={(e) => setKindFilter(e.target.value as KindFilter)}>
                <option value="all">{t('Todos', 'All')}</option>
                <option value="narrative">{t('Hechos del negocio', 'Business events')}</option>
                <option value="donation">{t('Donaciones', 'Donations')}</option>
              </select>
            </Field>
            <Field label={t('Año gravable', 'Tax year')} htmlFor="facts-period" className="w-full sm:w-36">
              <select id="facts-period" className={controlClass} value={periodFilter} onChange={(e) => setPeriodFilter(e.target.value)}>
                <option value="all">{t('Todos', 'All')}</option>
                {periods.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </Field>
            <label className="inline-flex h-10 cursor-pointer items-center gap-2 text-sm text-n-1000">
              <input type="checkbox" checked={!onlyActive} onChange={(e) => setOnlyActive(!e.target.checked)} className="h-4 w-4 accent-gold-600" />
              {t('Incluir los revocados', 'Include revoked')}
            </label>
          </div>

          {revokeError && (
            <div className="mb-4">
              <Notice alert>{t(`No se revocó el dato. ${revokeError}`, `The fact was not revoked. ${revokeError}`)}</Notice>
            </div>
          )}

          {visible.length === 0 ? (
            <p className="text-md text-n-700">{t('Ningún dato coincide con los filtros.', 'No fact matches the filters.')}</p>
          ) : (
            <TableScroll>
              <table className="tabla min-w-[60rem]">
                <caption className="sr-only">{t('Datos registrados', 'Recorded facts')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('Dato', 'Fact')}</th>
                    <th scope="col">{t('Tipo', 'Kind')}</th>
                    <th scope="col">{t('Año', 'Year')}</th>
                    <th scope="col" className="cifra">{t('Monto', 'Amount')}</th>
                    <th scope="col" className="pl-6!">{t('Registrado', 'Recorded')}</th>
                    <th scope="col">{t('Estado', 'Status')}</th>
                    <th scope="col" className="cifra">{t('Acciones', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((fact) => (
                    <FactRow
                      key={fact.id}
                      fact={fact}
                      history={fact.status === 'active' ? versionHistoryFor(fact, facts) : []}
                      language={language}
                      busy={pending}
                      onEdit={() => openForm(fact.id, factToFormState(fact))}
                      onRevoke={() => revoke(fact)}
                    />
                  ))}
                </tbody>
              </table>
            </TableScroll>
          )}
        </>
      )}
    </Page>
  );
}

export default ContextoPanel;
