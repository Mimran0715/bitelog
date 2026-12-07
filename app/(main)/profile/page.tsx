import { redirect } from 'next/navigation';
import { auth } from 'app/auth';
import { getUser } from 'app/db';
import { Card } from 'app/_components/forms';
import { Avatar } from '../account-menu';
import { ProfileForm } from './profile-form';
import { JournalSummary } from './journal-summary';
import { GoalsEditor } from './goals-editor';

export const metadata = { title: 'Profile · Bitelog' };

async function memberSince(email: string) {
  try {
    const [user] = await getUser(email);
    return user?.createdAt
      ? user.createdAt.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      : null;
  } catch {
    return null;
  }
}

export default async function ProfilePage({ searchParams }: { searchParams: { welcome?: string } }) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) redirect('/login?callbackUrl=/profile');
  const name = session.user?.name ?? null;
  const since = await memberSince(email);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      {searchParams.welcome && (
        <div className="mb-6 rounded-2xl bg-clay-50 p-5 text-clay-700">
          <p className="font-semibold">Welcome to bitelog{name ? `, ${name}` : ''}!</p>
          <p className="mt-1 text-sm">
            Pick a goal or two below, then log your first meal. Patterns show up after a couple of weeks.
          </p>
        </div>
      )}

      <header className="flex items-center gap-4">
        <Avatar user={{ name, email }} size="lg" />
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{name || 'Your profile'}</h1>
          <p className="truncate text-sm text-sand-500">
            {email}
            {since && <> · Member since {since}</>}
          </p>
        </div>
      </header>

      <div className="mt-8 space-y-6">
        <JournalSummary />
        <GoalsEditor />
        <Card title="Profile" description="How you appear in bitelog.">
          <ProfileForm name={name ?? ''} email={email} />
        </Card>
      </div>
    </div>
  );
}
