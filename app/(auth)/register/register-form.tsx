'use client';

import { useFormState } from 'react-dom';
import { register } from 'app/_lib/account-actions';
import { Field, FormAlert, PasswordField, SubmitButton } from 'app/_components/forms';

export function RegisterForm() {
  const [state, action] = useFormState(register, null);
  const errors = state?.fieldErrors ?? {};

  return (
    <form action={action} className="mt-8 space-y-4" noValidate>
      <FormAlert error={state?.error} />
      <Field
        label="Name"
        name="name"
        autoComplete="given-name"
        placeholder="What should we call you?"
        maxLength={64}
        error={errors.name}
        required
        autoFocus
      />
      <Field label="Email" name="email" type="email" autoComplete="email" maxLength={64} error={errors.email} required />
      <PasswordField
        label="Password"
        name="password"
        autoComplete="new-password"
        minLength={8}
        hint="At least 8 characters."
        error={errors.password}
        required
      />
      <SubmitButton pendingText="Creating account…" className="w-full">
        Create account
      </SubmitButton>
    </form>
  );
}
