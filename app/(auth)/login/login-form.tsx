'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { authErrorMessage, useAuth } from 'app/_lib/auth';
import { Field, FormAlert, PasswordField } from 'app/_components/forms';

/** Only allow same-site relative redirects. */
function safePath(target: string) {
  return target.startsWith('/') && !target.startsWith('//') ? target : '/';
}

export function LoginForm({ callbackUrl }: { callbackUrl: string }) {
  const auth = useAuth();
  const router = useRouter();
  const [step, setStep] = useState<'credentials' | 'newPassword'>('credentials');
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const target = safePath(callbackUrl);

  // Already signed in (e.g. came back to /login): go straight on.
  useEffect(() => {
    if (auth.status === 'signedIn') router.replace(target);
  }, [auth.status, router, target]);

  async function submit(form: FormData) {
    setPending(true);
    setError(undefined);
    try {
      if (step === 'credentials') {
        const result = await auth.signIn(String(form.get('email')).trim().toLowerCase(), String(form.get('password')));
        if (result === 'newPasswordRequired') setStep('newPassword');
      } else {
        await auth.completeNewPassword(String(form.get('newPassword')));
      }
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
      className="mt-8 space-y-4"
    >
      <FormAlert error={error} />
      {step === 'credentials' ? (
        <>
          <Field label="Email" name="email" type="email" autoComplete="email" required autoFocus />
          <PasswordField label="Password" name="password" autoComplete="current-password" required />
        </>
      ) : (
        <PasswordField
          label="Choose a new password"
          name="newPassword"
          autoComplete="new-password"
          hint="Your account needs a new password. Use 12+ characters with upper and lower case letters and a number."
          minLength={12}
          required
          autoFocus
        />
      )}
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-clay-600 px-4 text-sm font-medium text-sand-25 transition-colors hover:bg-clay-700 disabled:opacity-60"
      >
        {pending ? 'Signing in…' : step === 'credentials' ? 'Sign in' : 'Set password and sign in'}
      </button>
    </form>
  );
}
