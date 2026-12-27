'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/context/LanguageContext';
import { confirmSubscription, type ConfirmState } from './actions';

export function ConfirmForm({ id, token, initial }: { id: string; token: string; initial: ConfirmState }) {
  const { language, t } = useLanguage();
  const [state, action, pending] = useActionState(confirmSubscription, initial);
  const text = t.elite.alertCenter.subscriptions.confirmPage;
  const canConfirm = state === 'ready' || state === 'error';

  return (
    <main lang={language} className="mx-auto w-full max-w-2xl px-5 pt-10 pb-20 md:pt-16">
      <div aria-live="polite">
        <h1 className="font-heading text-4xl leading-tight text-n-1000">
          {state === 'confirmed' ? text.doneTitle : state === 'invalid' ? text.invalidTitle : text.title}
        </h1>
        <p className="mt-3 text-md leading-body text-n-800">
          {state === 'confirmed' ? text.doneBody : state === 'invalid' ? text.invalidBody : text.body}
        </p>
        {state === 'error' && (
          <p role="alert" className="mt-4 text-sm text-danger">
            {text.error}
          </p>
        )}
      </div>
      {canConfirm && (
        <form action={action} className="mt-6">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="token" value={token} />
          <Button type="submit" loading={pending}>
            {text.submit}
          </Button>
        </form>
      )}
    </main>
  );
}
