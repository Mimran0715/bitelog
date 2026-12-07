'use client';

import { useFormState } from 'react-dom';
import { updateProfile } from 'app/_lib/account-actions';
import { Field, FormAlert, SubmitButton } from 'app/_components/forms';

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const [state, action] = useFormState(updateProfile, null);

  return (
    <form action={action} className="space-y-4">
      <FormAlert error={state?.error} success={state?.success} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Name"
          name="name"
          defaultValue={name}
          autoComplete="given-name"
          maxLength={64}
          error={state?.fieldErrors?.name}
          required
        />
        <Field label="Email" name="email" defaultValue={email} disabled hint="Email can’t be changed yet." />
      </div>
      <SubmitButton variant="dark">Save profile</SubmitButton>
    </form>
  );
}
