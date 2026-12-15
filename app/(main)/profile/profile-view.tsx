'use client';

import { useState } from 'react';
import { authErrorMessage, useAuth, type AuthUser } from 'app/_lib/auth';
import { Card, Field, FormAlert } from 'app/_components/forms';
import { Avatar } from '../account-menu';
import { RequireAuth } from '../require-auth';
import { GoalsEditor } from './goals-editor';
import { JournalSummary } from './journal-summary';

export function ProfileView() {
  return (
    <RequireAuth>
      {(user) => (
        <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
          <header className="flex items-center gap-4">
            <Avatar user={user} size="lg" />
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-semibold tracking-tight">{user.name || 'Your profile'}</h1>
              <p className="truncate text-sm text-sand-500">{user.email}</p>
            </div>
          </header>

          <div className="mt-8 space-y-6">
            <JournalSummary />
            <GoalsEditor />
            <Card title="Profile" description="How you appear in bitelog.">
              <NameForm user={user} />
            </Card>
          </div>
        </div>
      )}
    </RequireAuth>
  );
}

/** The display name is a Cognito user attribute, so it's saved with Amplify, not our API. */
function NameForm({ user }: { user: AuthUser }) {
  const { updateName } = useAuth();
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ error?: string; success?: string }>({});

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const name = String(new FormData(e.currentTarget).get('name') ?? '').trim();
        if (!name) return setResult({ error: 'Tell us what to call you.' });
        setPending(true);
        try {
          await updateName(name);
          setResult({ success: 'Saved.' });
        } catch (err) {
          setResult({ error: authErrorMessage(err) });
        } finally {
          setPending(false);
        }
      }}
      className="space-y-4"
    >
      <FormAlert error={result.error} success={result.success} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" name="name" defaultValue={user.name ?? ''} autoComplete="given-name" maxLength={64} required />
        <Field label="Email" name="email" defaultValue={user.email} disabled hint="Email can’t be changed." />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-10 items-center rounded-xl bg-sand-900 px-4 text-sm font-medium text-sand-25 hover:bg-sand-800 disabled:opacity-60"
      >
        {pending ? 'Saving…' : 'Save profile'}
      </button>
    </form>
  );
}
