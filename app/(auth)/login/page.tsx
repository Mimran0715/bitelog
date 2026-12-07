import Link from 'next/link';
import { LoginForm } from './login-form';

export const metadata = { title: 'Sign in · Bitelog' };

export default function LoginPage({
  searchParams,
}: {
  searchParams: { callbackUrl?: string };
}) {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
      <p className="mt-2 text-sm text-sand-500">Sign in to pick up where you left off.</p>
      <LoginForm callbackUrl={searchParams.callbackUrl ?? '/'} />
      <p className="mt-8 text-center text-sm text-sand-600">
        New to bitelog?{' '}
        <Link href="/register" className="font-medium text-clay-700 underline-offset-2 hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
