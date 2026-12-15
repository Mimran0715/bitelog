'use client';

import Link from 'next/link';
import { daysAgoKey } from 'app/_lib/dates';
import { HISTORY_DAYS, useJournal } from 'app/_lib/journal';

/** Consecutive days with an entry, ending today (or yesterday if today is empty). */
function currentStreak(days: Set<string>) {
  let start = days.has(daysAgoKey(0)) ? 0 : 1;
  let streak = 0;
  while (days.has(daysAgoKey(start + streak))) streak++;
  return streak;
}

export function JournalSummary() {
  const { ready, entries, checkIns } = useJournal();
  const days = new Set(entries.map((e) => e.localDate));
  const photos = entries.filter((e) => e.photoKey).length;

  const stats = [
    { label: 'Day streak', value: currentStreak(days) },
    { label: 'Meals logged', value: entries.length },
    { label: 'Days journaled', value: days.size },
    { label: 'Check-ins', value: checkIns.length },
    { label: 'Photos', value: photos },
  ];

  return (
    <section className="rounded-2xl border border-sand-200 bg-sand-25 p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">Your journal at a glance</h2>
        <span className="mr-auto text-xs text-sand-400">last {HISTORY_DAYS} days</span>
        <Link href="/journal" className="text-sm font-medium text-clay-700 hover:underline">
          Open journal
        </Link>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label}>
            <dt className="text-xs text-sand-500">{s.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{ready ? s.value : '–'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
