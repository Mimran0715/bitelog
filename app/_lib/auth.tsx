'use client';

import { Amplify } from 'aws-amplify';
import {
  confirmSignIn,
  fetchAuthSession,
  fetchUserAttributes,
  signIn as amplifySignIn,
  signOut as amplifySignOut,
  updatePassword,
  updateUserAttributes,
} from 'aws-amplify/auth';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { config, localMode } from './config';

// Sign-in with Amazon Cognito through Amplify Auth. Amplify runs the SRP
// protocol (the password itself is never sent), stores the tokens in the
// browser and refreshes them. The API Gateway JWT authorizer is the real
// security boundary; page guards in the UI are only for convenience.
//
// In local mode (no Cognito configured) a fake session stands in, so the app
// works against the backend's local dev server without AWS.

if (!localMode) {
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: config.userPoolId,
        userPoolClientId: config.userPoolClientId,
        loginWith: { email: true },
      },
    },
  });
}

export type AuthUser = { email: string; name: string | null };

type AuthState =
  | { status: 'loading'; user: null }
  | { status: 'signedOut'; user: null }
  | { status: 'signedIn'; user: AuthUser };

export type SignInResult = 'signedIn' | 'newPasswordRequired';

type AuthContextValue = AuthState & {
  signIn(email: string, password: string): Promise<SignInResult>;
  /** Finish sign-in for an account that must choose a new password. */
  completeNewPassword(newPassword: string): Promise<void>;
  signOut(): Promise<void>;
  /** Cognito ID token for the Authorization header, or null when signed out. */
  getToken(): Promise<string | null>;
  changePassword(oldPassword: string, newPassword: string): Promise<void>;
  updateName(name: string): Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const LOCAL_KEY = 'bitelog.localSignedIn';
const LOCAL_USER: AuthUser = { email: 'local-user@localhost', name: 'Local user' };

async function loadUser(): Promise<AuthUser | null> {
  try {
    const session = await fetchAuthSession();
    if (!session.tokens?.idToken) return null;
    const attrs = await fetchUserAttributes();
    return { email: attrs.email ?? '', name: attrs.name || null };
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null });

  const refresh = useCallback(async () => {
    if (localMode) {
      const signedIn = sessionStorage.getItem(LOCAL_KEY) !== 'false';
      setState(signedIn ? { status: 'signedIn', user: LOCAL_USER } : { status: 'signedOut', user: null });
      return;
    }
    const user = await loadUser();
    setState(user ? { status: 'signedIn', user } : { status: 'signedOut', user: null });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Stable across renders so the API client built from it isn't recreated.
  const getToken = useCallback(async () => {
    if (localMode) return null; // the local dev server fakes auth
    const session = await fetchAuthSession(); // refreshes an expired token
    return session.tokens?.idToken?.toString() ?? null;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,

      async signIn(email, password) {
        if (localMode) {
          sessionStorage.setItem(LOCAL_KEY, 'true');
          await refresh();
          return 'signedIn';
        }
        try {
          const result = await amplifySignIn({ username: email, password });
          if (result.nextStep.signInStep === 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED') return 'newPasswordRequired';
          if (!result.isSignedIn) throw new Error(`Unsupported sign-in step: ${result.nextStep.signInStep}`);
        } catch (err) {
          // A session from an earlier visit is still valid: just use it.
          if ((err as Error).name !== 'UserAlreadyAuthenticatedException') throw err;
        }
        await refresh();
        return 'signedIn';
      },

      async completeNewPassword(newPassword) {
        const result = await confirmSignIn({ challengeResponse: newPassword });
        if (!result.isSignedIn) throw new Error(`Unsupported sign-in step: ${result.nextStep.signInStep}`);
        await refresh();
      },

      async signOut() {
        if (localMode) sessionStorage.setItem(LOCAL_KEY, 'false');
        else await amplifySignOut();
        await refresh();
      },

      getToken,

      async changePassword(oldPassword, newPassword) {
        if (localMode) return;
        await updatePassword({ oldPassword, newPassword });
      },

      async updateName(name) {
        if (!localMode) await updateUserAttributes({ userAttributes: { name } });
        await refresh();
      },
    }),
    [state, refresh, getToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Friendly text for Cognito errors. */
export function authErrorMessage(err: unknown): string {
  const name = (err as Error)?.name;
  switch (name) {
    case 'NotAuthorizedException':
    case 'UserNotFoundException':
      return 'That email and password don’t match.';
    case 'InvalidPasswordException':
      return 'Use at least 12 characters, with an uppercase letter, a lowercase letter and a number.';
    case 'LimitExceededException':
    case 'TooManyRequestsException':
      return 'Too many attempts. Wait a few minutes and try again.';
    case 'PasswordResetRequiredException':
      return 'This account needs a password reset. Ask the admin to set a new password.';
    default:
      return 'Something went wrong. Please try again.';
  }
}
