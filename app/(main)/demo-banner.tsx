'use client';

import Link from 'next/link';
import { useJournal } from 'app/_lib/journal';

/** Shown to visitors who aren't signed in: they're looking at sample data. */
export function DemoBanner() {
  const { mode, ready } = useJournal();
  if (!ready || mode !== 'demo') return null;
  return (
    <div className="shrink-0 border-b border-honey/40 bg-honey/15 px-4 py-2 text-center text-sm text-sand-800">
      You’re exploring a demo with sample data. What you log stays in this tab only.{' '}
      <Link href="/login" className="font-medium underline underline-offset-2">
        Sign in
      </Link>{' '}
      to use your own journal.
    </div>
  );
}
