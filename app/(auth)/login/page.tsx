import Link from 'next/link';
import { localMode } from 'app/_lib/config';
import { LoginForm } from './login-form';

export const metadata = { title: 'Sign in · Bitelog' };

export default function LoginPage({ searchParams }: { searchParams: { callbackUrl?: string } }) {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
      <p className="mt-2 text-sm text-sand-500">Sign in to pick up where you left off.</p>
      {localMode && (
        <p className="mt-4 rounded-xl bg-honey/15 px-3.5 py-2.5 text-sm text-sand-700">
          Local mode: no Cognito is configured, so any email and password signs you in as the local dev user.
        </p>
      )}
      <LoginForm callbackUrl={searchParams.callbackUrl ?? '/'} />
      <p className="mt-8 text-center text-sm text-sand-600">
        Accounts are invite-only.{' '}
        <Link href="/" className="font-medium text-clay-700 underline-offset-2 hover:underline">
          Try the demo
        </Link>{' '}
        with sample data.
      </p>
    </>
  );
}
