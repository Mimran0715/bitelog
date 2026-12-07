import { redirect } from 'next/navigation';
import { auth } from 'app/auth';
import { Card } from 'app/_components/forms';
import { ChangePasswordForm, DeleteAccountForm } from './account-forms';
import { DataSettings, DisplaySettings } from './local-settings';

export const metadata = { title: 'Settings · Bitelog' };

export default async function SettingsPage() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) redirect('/login?callbackUrl=/settings');

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-sand-500">Signed in as {email}</p>
      </header>

      <div className="mt-8 space-y-6">
        <Card title="Display" description="Saved in this browser.">
          <DisplaySettings />
        </Card>

        <Card title="Password" description="Use at least 8 characters.">
          <ChangePasswordForm />
        </Card>

        <Card title="Your data" description="Journal entries and goals are currently stored in this browser only.">
          <DataSettings />
        </Card>

        <Card
          title="Delete account"
          tone="danger"
          description="Permanently deletes your account and signs you out. Journal data in this browser is cleared too. This can’t be undone."
        >
          <DeleteAccountForm />
        </Card>
      </div>
    </div>
  );
}
