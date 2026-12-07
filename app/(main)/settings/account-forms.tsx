'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState } from 'react-dom';
import { changePassword, deleteAccount } from 'app/_lib/account-actions';
import { clearLocalData } from 'app/_lib/preferences-store';
import { FormAlert, PasswordField, SubmitButton } from 'app/_components/forms';

export function ChangePasswordForm() {
  const [state, action] = useFormState(changePassword, null);
  const formRef = useRef<HTMLFormElement>(null);
  const errors = state?.fieldErrors ?? {};

  useEffect(() => {
    if (state?.success) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="space-y-4">
      <FormAlert error={state?.error} success={state?.success} />
      <div className="grid gap-4 sm:grid-cols-2">
        <PasswordField
          label="Current password"
          name="currentPassword"
          autoComplete="current-password"
          error={errors.currentPassword}
          required
        />
        <PasswordField
          label="New password"
          name="newPassword"
          autoComplete="new-password"
          minLength={8}
          error={errors.newPassword}
          required
        />
      </div>
      <SubmitButton variant="dark" pendingText="Updating…">
        Update password
      </SubmitButton>
    </form>
  );
}

export function DeleteAccountForm() {
  const [state, action] = useFormState(deleteAccount, null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (state?.success === 'deleted') {
      clearLocalData();
      window.location.assign('/');
    }
  }, [state]);

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="inline-flex h-10 items-center rounded-xl border border-clay-200 px-4 text-sm font-medium text-clay-700 hover:bg-clay-50"
      >
        Delete my account…
      </button>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <FormAlert error={state?.error} />
      <PasswordField
        label="Enter your password to confirm"
        name="password"
        autoComplete="current-password"
        error={state?.fieldErrors?.password}
        className="max-w-sm"
        required
        autoFocus
      />
      <div className="flex gap-2">
        <SubmitButton variant="danger" pendingText="Deleting…">
          Permanently delete account
        </SubmitButton>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="inline-flex h-10 items-center rounded-xl px-4 text-sm font-medium text-sand-600 hover:bg-sand-100"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
