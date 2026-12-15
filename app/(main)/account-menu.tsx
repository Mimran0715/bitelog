'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from 'app/_lib/auth';

export type NavUser = { name: string | null; email: string };

export function initials(user: NavUser) {
  const source = user.name?.trim() || user.email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (user.name ? parts[1]?.[0] ?? '' : '')).toUpperCase() || '?';
}

export function Avatar({ user, size = 'sm' }: { user: NavUser; size?: 'sm' | 'lg' }) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full bg-clay-100 font-semibold text-clay-700 ${
        size === 'lg' ? 'h-16 w-16 text-xl' : 'h-8 w-8 text-xs'
      }`}
    >
      {initials(user)}
    </span>
  );
}

export function AccountMenu() {
  const auth = useAuth();
  const user = auth.user;
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (auth.status === 'loading') return <span className="block h-8 w-8" />;

  if (!user) {
    return (
      <Link
        href="/login"
        className="rounded-full px-3 py-1.5 text-sm font-medium text-sand-600 hover:bg-sand-100 hover:text-sand-900"
      >
        Sign in
      </Link>
    );
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Account menu"
        className="rounded-full ring-clay-200 transition-shadow hover:ring-4 focus-visible:outline-none focus-visible:ring-4"
      >
        <Avatar user={user} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-11 z-20 w-60 overflow-hidden rounded-2xl border border-sand-200 bg-sand-25 py-1.5 shadow-lg shadow-sand-900/10"
        >
          <div className="border-b border-sand-100 px-4 pb-2.5 pt-1.5">
            <p className="truncate text-sm font-medium text-sand-900">{user.name || 'Your account'}</p>
            <p className="truncate text-xs text-sand-500">{user.email}</p>
          </div>
          <MenuLink href="/profile">Profile &amp; goals</MenuLink>
          <MenuLink href="/settings">Settings</MenuLink>
          <div className="border-t border-sand-100 pt-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={async () => {
                await auth.signOut();
                router.push('/');
              }}
              className="block w-full px-4 py-2 text-left text-sm text-sand-700 hover:bg-sand-100"
            >
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MenuLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} role="menuitem" className="block px-4 py-2 text-sm text-sand-700 hover:bg-sand-100">
      {children}
    </Link>
  );
}
