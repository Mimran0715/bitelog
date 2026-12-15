'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth, type AuthUser } from 'app/_lib/auth';

/**
 * Client-side page guard for /profile and /settings. It only decides what to
 * render: the API's JWT authorizer is what actually protects the data.
 */
export function RequireAuth({ children }: { children: (user: AuthUser) => React.ReactNode }) {
  const auth = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (auth.status === 'signedOut') router.replace(`/login?callbackUrl=${encodeURIComponent(pathname)}`);
  }, [auth.status, pathname, router]);

  if (auth.status !== 'signedIn') return <div className="flex-1" />;
  return <>{children(auth.user)}</>;
}
