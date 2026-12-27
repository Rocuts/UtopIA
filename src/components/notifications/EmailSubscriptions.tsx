'use client';

/** Avisos por correo de la empresa: quién los recibe, agregar, cambiar y quitar. */

import { useId, useState, type FormEvent } from 'react';
import { controlClass, Field, LoadingRows, Notice, TableScroll } from '@/components/workspace/accounting/ui';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { GlassModal } from '@/components/ui/GlassModal';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/design-system/components/Toast';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import type {
  EmailSubscription,
  EmailSubscriptionList,
  SubscribableEvent,
} from '@/lib/notifications/subscription-events';
import {
  changeEvents,
  errorCode,
  eventOptions,
  formIssue,
  listSubscriptions,
  receivedEvents,
  removeSubscription,
  requestSubscription,
} from './email-subscriptions';

const withEmail = (text: string, email: string) => text.replace('{email}', email);

export function EmailSubscriptions() {
  const { t } = useLanguage();
  const s = t.elite.alertCenter.subscriptions;
  const { toast } = useToast();
  const { data, loading, error, reload } = useAsyncResource(listSubscriptions);
  const [form, setForm] = useState<{ record: EmailSubscription | null } | null>(null);
  const [removing, setRemoving] = useState<EmailSubscription | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function save(email: string, events: string[]) {
    if (form?.record) {
      await changeEvents(form.record.id, events);
      toast('success', withEmail(s.updated, email));
    } else {
      await add(email, events);
    }
    setForm(null);
    await reload({ silent: true });
  }

  async function add(email: string, events: string[]) {
    const { confirmation } = await requestSubscription(email, events);
    const ok = confirmation === 'sent' || confirmation === 'not_needed';
    toast(ok ? 'success' : 'warning', withEmail(s.outcomes[confirmation], email), ok ? undefined : 8000);
  }

  async function resend(sub: EmailSubscription) {
    setBusyId(sub.id);
    try {
      await add(sub.email, receivedEvents(sub));
    } catch (err) {
      toast('error', s.errors[errorCode(err)], 6000);
    } finally {
      setBusyId(null);
    }
  }

  async function remove(sub: EmailSubscription) {
    setBusyId(sub.id);
    try {
      await removeSubscription(sub.id);
      toast('success', withEmail(s.removed, sub.email));
      setRemoving(null);
      await reload({ silent: true });
    } catch (err) {
      toast('error', s.errors[errorCode(err)], 6000);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <EmailSubscriptionsView
        status={error ? 'error' : loading && !data ? 'loading' : 'ready'}
        data={data}
        busyId={busyId}
        onRetry={() => void reload()}
        onAdd={() => setForm({ record: null })}
        onEdit={(record) => setForm({ record })}
        onRemove={setRemoving}
        onResend={(sub) => void resend(sub)}
      />
      {form && data && (
        <SubscriptionForm
          record={form.record}
          list={data}
          onClose={() => setForm(null)}
          onSave={save}
        />
      )}
      <GlassModal
        open={removing !== null}
        onClose={() => setRemoving(null)}
        size="sm"
        title={s.removeTitle}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoving(null)}>{s.cancel}</Button>
            <Button
              variant="danger"
              loading={removing !== null && busyId === removing.id}
              onClick={() => removing && void remove(removing)}
            >
              {s.remove}
            </Button>
          </>
        }
      >
        <p className="break-words py-2 text-sm leading-body text-n-1000">
          {removing && withEmail(s.removeBody, removing.email)}
        </p>
      </GlassModal>
    </>
  );
}

export interface EmailSubscriptionsViewProps {
  status: 'loading' | 'error' | 'ready';
  data?: EmailSubscriptionList;
  busyId?: string | null;
  onRetry?: () => void;
  onAdd?: () => void;
  onEdit?: (sub: EmailSubscription) => void;
  onRemove?: (sub: EmailSubscription) => void;
  onResend?: (sub: EmailSubscription) => void;
}

export function EmailSubscriptionsView({
  status,
  data,
  busyId,
  onRetry,
  onAdd,
  onEdit,
  onRemove,
  onResend,
}: EmailSubscriptionsViewProps) {
  const { t } = useLanguage();
  const s = t.elite.alertCenter.subscriptions;
  const headingId = useId();
  const offered = data?.events ?? [];

  return (
    <section aria-labelledby={headingId}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="max-w-2xl">
          <h2 id={headingId} className="font-heading text-xl text-n-1000">{s.title}</h2>
          <p className="mt-2 text-sm leading-body text-n-700">{s.body}</p>
        </div>
        {status === 'ready' && offered.length > 0 && (
          <Button variant="secondary" onClick={onAdd}>{s.add}</Button>
        )}
      </div>

      <div className="mt-5 space-y-5">
        {status === 'error' ? (
          <Notice alert action={<Button variant="secondary" onClick={onRetry}>{t.elite.alertCenter.retry}</Button>}>
            {s.loadError}
          </Notice>
        ) : status === 'loading' || !data ? (
          <LoadingRows label={s.loading} />
        ) : (
          <>
            {offered.length === 0 ? (
              <Notice>{s.noEvents}</Notice>
            ) : (
              !data.delivery && <Notice>{s.noDelivery}</Notice>
            )}
            {data.items.length === 0 ? (
              <p className="text-md leading-body text-n-700">{s.empty}</p>
            ) : (
              <TableScroll>
                <table className="tabla min-w-[44rem]">
                  <thead>
                    <tr>
                      <th scope="col">{s.email}</th>
                      <th scope="col">{s.notices}</th>
                      <th scope="col">{s.state}</th>
                      <th scope="col"><span className="sr-only">{s.actions}</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((sub) => (
                      <tr key={sub.id}>
                        <td className="break-all text-n-1000">{sub.email}</td>
                        <td>
                          {sub.events.includes('*')
                            ? s.allEvents
                            : receivedEvents(sub).map((e) => s.events[e].label).join(', ')}
                        </td>
                        <td className="whitespace-nowrap">
                          <Badge variant="status" status={sub.confirmed ? 'success' : 'warning'}>
                            {sub.confirmed ? s.confirmed : s.unconfirmed}
                          </Badge>
                        </td>
                        <td className="w-px whitespace-nowrap text-right">
                          {!sub.confirmed && data.delivery && receivedEvents(sub).length > 0 && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="max-md:h-10"
                              loading={busyId === sub.id}
                              aria-label={`${s.sendConfirmation}: ${sub.email}`}
                              onClick={() => onResend?.(sub)}
                            >
                              {s.sendConfirmation}
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="max-md:h-10"
                            aria-label={`${s.edit}: ${sub.email}`}
                            onClick={() => onEdit?.(sub)}
                          >
                            {s.edit}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="max-md:h-10"
                            aria-label={`${s.remove}: ${sub.email}`}
                            onClick={() => onRemove?.(sub)}
                          >
                            {s.remove}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function SubscriptionForm({
  record,
  list,
  onClose,
  onSave,
}: {
  record: EmailSubscription | null;
  list: EmailSubscriptionList;
  onClose: () => void;
  onSave: (email: string, events: string[]) => Promise<void>;
}) {
  const { t } = useLanguage();
  const s = t.elite.alertCenter.subscriptions;
  const id = useId();
  const [email, setEmail] = useState(record?.email ?? '');
  const [events, setEvents] = useState<SubscribableEvent[]>(record ? receivedEvents(record) : list.events);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const others = list.items.filter((sub) => sub.id !== record?.id);
    const issue = formIssue(email, events, others);
    setError(issue && s.errors[issue]);
    if (issue) return;
    setSaving(true);
    try {
      await onSave(email.trim().toLowerCase(), events);
    } catch (err) {
      setError(s.errors[errorCode(err)]);
      setSaving(false);
    }
  }

  return (
    <GlassModal
      open
      onClose={onClose}
      dismissOnBackdrop={false}
      title={record ? s.edit : s.add}
      description={record?.email}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{s.cancel}</Button>
          <Button type="submit" form={`${id}-form`} loading={saving}>{s.save}</Button>
        </>
      }
    >
      <form id={`${id}-form`} onSubmit={submit} noValidate className="flex flex-col gap-4 py-2">
        {!record && (
          <Field label={s.email} htmlFor={`${id}-email`} hint={list.delivery ? s.addHint : s.noDelivery}>
            <input
              id={`${id}-email`}
              type="email"
              required
              maxLength={254}
              autoComplete="off"
              className={controlClass}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
        )}
        <fieldset>
          <legend className="mb-1 text-xs font-medium text-n-700">{s.eventsLegend}</legend>
          {eventOptions(list.events, record).map(({ event, sentNow }) => (
            <label key={event} className="flex min-h-10 items-start gap-3 py-2 text-sm text-n-1000">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-n-900"
                checked={events.includes(event)}
                onChange={(e) =>
                  setEvents((prev) => (e.target.checked ? [...prev, event] : prev.filter((x) => x !== event)))
                }
              />
              <span>
                {s.events[event].label}
                <span className="mt-0.5 block text-xs leading-body text-n-700">
                  {s.events[event].hint}
                  {!sentNow && ` ${s.notSentNow}`}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
        {error && <Notice alert>{error}</Notice>}
      </form>
    </GlassModal>
  );
}
