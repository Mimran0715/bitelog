'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AccountMenu, type NavUser } from './account-menu';

const links = [
  { href: '/', label: 'Log' },
  { href: '/journal', label: 'Journal' },
  { href: '/analytics', label: 'Analytics' },
];

export function Nav({ user }: { user: NavUser | null }) {
  const pathname = usePathname();

  return (
    <header className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-sand-200 bg-sand-25/80 px-4 backdrop-blur sm:px-6">
      <Link href="/" className="justify-self-start text-lg font-semibold tracking-tight text-sand-900">
        bite<span className="text-clay-600">log</span>
      </Link>
      <nav className="flex gap-1 text-sm">
        {links.map(({ href, label }) => {
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`rounded-full px-3 py-1.5 font-medium transition-colors ${
                active
                  ? 'bg-sand-900 text-sand-25'
                  : 'text-sand-600 hover:bg-sand-100 hover:text-sand-900'
              }`}
            >
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="justify-self-end">
        <AccountMenu user={user} />
      </div>
    </header>
  );
}
