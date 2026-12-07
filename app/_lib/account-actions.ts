'use server';

import { AuthError } from 'next-auth';
import { compare } from 'bcrypt-ts';
import { auth, signIn, signOut, update } from 'app/auth';
import { createUser, deleteUser, getUser, updateUserName, updateUserPassword } from 'app/db';

export type FormState = {
  error?: string;
  fieldErrors?: Partial<Record<string, string>>;
  success?: string;
} | null;

const MIN_PASSWORD = 8;
const MAX_FIELD = 64; // matches the VARCHAR(64) columns
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const str = (form: FormData, key: string) => String(form.get(key) ?? '').trim();

/** Only allow same-site relative redirects. */
function safeRedirect(target: string) {
  return target.startsWith('/') && !target.startsWith('//') ? target : '/';
}

function passwordError(password: string) {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (password.length > 72) return 'Use 72 characters or fewer.'; // bcrypt limit
  return undefined;
}

async function signInWithCredentials(email: string, password: string, redirectTo: string): Promise<FormState> {
  try {
    await signIn('credentials', { email, password, redirectTo });
  } catch (error) {
    if (error instanceof AuthError) {
      if (error.type !== 'CredentialsSignin') console.error('[auth] sign-in failed:', error.cause ?? error);
      return error.type === 'CredentialsSignin'
        ? { error: 'That email and password don’t match.' }
        : { error: 'We couldn’t sign you in right now. Please try again.' };
    }
    throw error; // includes Next's redirect signal on success
  }
  return null;
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const email = str(form, 'email').toLowerCase();
  const password = String(form.get('password') ?? '');
  if (!email || !password) return { error: 'Enter your email and password.' };
  return signInWithCredentials(email, password, safeRedirect(str(form, 'callbackUrl')));
}

export async function register(_: FormState, form: FormData): Promise<FormState> {
  const name = str(form, 'name');
  const email = str(form, 'email').toLowerCase();
  const password = String(form.get('password') ?? '');

  const fieldErrors: Record<string, string> = {};
  if (!name) fieldErrors.name = 'Tell us what to call you.';
  else if (name.length > MAX_FIELD) fieldErrors.name = 'That name is too long.';
  if (!EMAIL_RE.test(email) || email.length > MAX_FIELD) fieldErrors.email = 'Enter a valid email address.';
  const pwError = passwordError(password);
  if (pwError) fieldErrors.password = pwError;
  if (Object.keys(fieldErrors).length) return { fieldErrors };

  try {
    if ((await getUser(email)).length > 0) {
      return { fieldErrors: { email: 'An account with this email already exists.' } };
    }
    await createUser(email, password, name);
  } catch (error) {
    console.error('[account]', error);
    return { error: 'We couldn’t create your account right now. Please try again.' };
  }

  return signInWithCredentials(email, password, '/profile?welcome=1');
}

export async function logout() {
  await signOut({ redirectTo: '/' });
}

async function requireEmail() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) throw new Error('Not signed in');
  return email;
}

export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  const email = await requireEmail();
  const name = str(form, 'name');
  if (!name) return { fieldErrors: { name: 'Name can’t be empty.' } };
  if (name.length > MAX_FIELD) return { fieldErrors: { name: 'That name is too long.' } };

  try {
    await updateUserName(email, name);
    await update({ user: { name } });
  } catch (error) {
    console.error('[account]', error);
    return { error: 'Couldn’t save your profile. Please try again.' };
  }
  return { success: 'Profile saved.' };
}

async function verifyPassword(email: string, password: string) {
  const [user] = await getUser(email);
  return !!user?.password && (await compare(password, user.password));
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const email = await requireEmail();
  const current = String(form.get('currentPassword') ?? '');
  const next = String(form.get('newPassword') ?? '');

  const pwError = passwordError(next);
  if (pwError) return { fieldErrors: { newPassword: pwError } };
  if (next === current) return { fieldErrors: { newPassword: 'Choose a password you haven’t used here.' } };

  try {
    if (!(await verifyPassword(email, current))) {
      return { fieldErrors: { currentPassword: 'That’s not your current password.' } };
    }
    await updateUserPassword(email, next);
  } catch (error) {
    console.error('[account]', error);
    return { error: 'Couldn’t update your password. Please try again.' };
  }
  return { success: 'Password updated.' };
}

export async function deleteAccount(_: FormState, form: FormData): Promise<FormState> {
  const email = await requireEmail();
  const password = String(form.get('password') ?? '');

  try {
    if (!(await verifyPassword(email, password))) {
      return { fieldErrors: { password: 'That password isn’t right.' } };
    }
    await deleteUser(email);
  } catch (error) {
    console.error('[account]', error);
    return { error: 'Couldn’t delete your account. Please try again.' };
  }
  // The client clears this browser's local journal data, then navigates home.
  await signOut({ redirect: false });
  return { success: 'deleted' };
}
