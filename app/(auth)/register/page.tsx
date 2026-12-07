import Link from 'next/link';
import { RegisterForm } from './register-form';

export const metadata = { title: 'Create account · Bitelog' };

export default function RegisterPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Create your journal</h1>
      <p className="mt-2 text-sm text-sand-500">It takes a few seconds. No calorie counting required.</p>
      <RegisterForm />
      <p className="mt-8 text-center text-sm text-sand-600">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-clay-700 underline-offset-2 hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
