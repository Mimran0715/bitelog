'use client';

import { useFormState } from 'react-dom';
import { login } from 'app/_lib/account-actions';
import { Field, FormAlert, PasswordField, SubmitButton } from 'app/_components/forms';

/** NextAuth passes an absolute callbackUrl; keep only the same-site path. */
function toPath(url: string) {
  try {
    const parsed = new URL(url, 'http://local');
    return parsed.pathname + parsed.search;
  } catch {
    return '/';
  }
}

export function LoginForm({ callbackUrl }: { callbackUrl: string }) {
  const [state, action] = useFormState(login, null);

  return (
    <form action={action} className="mt-8 space-y-4">
      <FormAlert error={state?.error} />
      <input type="hidden" name="callbackUrl" value={toPath(callbackUrl)} />
      <Field label="Email" name="email" type="email" autoComplete="email" required autoFocus />
      <PasswordField label="Password" name="password" autoComplete="current-password" required />
      <SubmitButton pendingText="Signing in…" className="w-full">
        Sign in
      </SubmitButton>
    </form>
  );
}
