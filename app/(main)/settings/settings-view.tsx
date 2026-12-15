'use client';

import { useRef, useState } from 'react';
import { authErrorMessage, useAuth } from 'app/_lib/auth';
import { localMode } from 'app/_lib/config';
import { daysAgoKey } from 'app/_lib/dates';
import { HISTORY_DAYS, useJournal } from 'app/_lib/journal';
import { savePreferences, usePreferences } from 'app/_lib/preferences-store';
import { Card, FormAlert, PasswordField } from 'app/_components/forms';
import { RequireAuth } from '../require-auth';

export function SettingsView() {
  return (
    <RequireAuth>
      {(user) => (
        <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
          <header>
            <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
            <p className="mt-1 text-sm text-sand-500">Signed in as {user.email}</p>
          </header>

          <div className="mt-8 space-y-6">
            <Card title="Display" description="Saved in this browser.">
              <DisplaySettings />
            </Card>
            <Card title="Password" description="At least 12 characters, with upper and lower case letters and a number.">
              <ChangePasswordForm />
            </Card>
            <Card title="Your data" description="Download your entries, check-ins and goals as JSON.">
              <ExportData />
            </Card>
          </div>
        </div>
      )}
    </RequireAuth>
  );
}

function DisplaySettings() {
  const prefs = usePreferences();
  return (
    <Toggle
      label="Show calorie and macro estimates"
      description="Turn off to keep your journal about what you ate and how you felt, without the numbers."
      checked={prefs.showNutrition}
      disabled={!prefs.ready}
      onChange={(showNutrition) => savePreferences({ showNutrition })}
    />
  );
}

/** Cognito checks the current password and the password policy. */
function ChangePasswordForm() {
  const { changePassword } = useAuth();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ error?: string; success?: string }>({});

  return (
    <form
      ref={formRef}
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        setPending(true);
        try {
          await changePassword(String(form.get('currentPassword')), String(form.get('newPassword')));
          formRef.current?.reset();
          setResult({ success: localMode ? 'Local mode: nothing to change.' : 'Password updated.' });
        } catch (err) {
          const name = (err as Error).name;
          setResult({
            error: name === 'NotAuthorizedException' ? 'Your current password is incorrect.' : authErrorMessage(err),
          });
        } finally {
          setPending(false);
        }
      }}
      className="space-y-4"
    >
      <FormAlert error={result.error} success={result.success} />
      <div className="grid gap-4 sm:grid-cols-2">
        <PasswordField label="Current password" name="currentPassword" autoComplete="current-password" required />
        <PasswordField label="New password" name="newPassword" autoComplete="new-password" minLength={12} required />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-10 items-center rounded-xl bg-sand-900 px-4 text-sm font-medium text-sand-25 hover:bg-sand-800 disabled:opacity-60"
      >
        {pending ? 'Updating…' : 'Update password'}
      </button>
    </form>
  );
}

function ExportData() {
  const { api } = useJournal();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function exportData() {
    setPending(true);
    setError(undefined);
    try {
      const from = daysAgoKey(HISTORY_DAYS - 1);
      const to = daysAgoKey(0);
      const [entries, checkIns, goals] = await Promise.all([api.listEntries(from, to), api.listCheckIns(from, to), api.listGoals()]);
      // Presigned photo URLs expire within the hour, so leave them out of the file.
      const data = { exportedAt: new Date().toISOString(), from, to, entries: entries.map(({ photoUrl, ...e }) => e), checkIns, goals };
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: `bitelog-export-${to}.json` }).click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Couldn’t export right now. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={exportData}
        disabled={pending}
        className="inline-flex h-10 items-center rounded-xl border border-sand-200 bg-sand-25 px-4 text-sm font-medium text-sand-800 hover:bg-sand-100 disabled:opacity-60"
      >
        {pending ? 'Preparing…' : `Export last ${HISTORY_DAYS} days`}
      </button>
      {error && <span className="text-sm text-clay-700">{error}</span>}
    </div>
  );
}

function Toggle({
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-6">
      <span>
        <span className="block text-sm font-medium text-sand-900">{label}</span>
        <span className="mt-0.5 block text-sm text-sand-500">{description}</span>
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="h-6 w-11 rounded-full bg-sand-300 transition-colors peer-checked:bg-clay-600 peer-focus-visible:ring-4 peer-focus-visible:ring-clay-100 peer-disabled:opacity-50" />
        <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-sand-25 shadow transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}
