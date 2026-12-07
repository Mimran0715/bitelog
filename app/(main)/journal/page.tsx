'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { dayKey, daysAgoKey, longDayLabel, relativeDayLabel, timeLabel } from 'app/_lib/dates';
import { deleteEntry, useJournal } from 'app/_lib/journal-store';
import { usePreferences } from 'app/_lib/preferences-store';
import type { CheckIn, JournalEntry, Metric } from 'app/_lib/types';

type Day = { key: string; entries: JournalEntry[]; checkIn?: CheckIn };

function groupByDay(entries: JournalEntry[], checkIns: CheckIn[]): Day[] {
  const byKey = new Map<string, Day>();
  byKey.set(daysAgoKey(0), { key: daysAgoKey(0), entries: [] }); // today is always listed
  for (const entry of entries) {
    const key = dayKey(new Date(entry.eatenAt));
    if (!byKey.has(key)) byKey.set(key, { key, entries: [] });
    byKey.get(key)!.entries.push(entry);
  }
  for (const checkIn of checkIns) {
    const day = byKey.get(checkIn.day);
    if (day) day.checkIn = checkIn;
  }
  for (const day of byKey.values()) day.entries.reverse(); // chronological within a day
  return Array.from(byKey.values()).sort((a, b) => b.key.localeCompare(a.key));
}

export default function JournalPage() {
  const { ready, entries, checkIns } = useJournal();
  const { showNutrition } = usePreferences();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [showDetailOnMobile, setShowDetailOnMobile] = useState(false);

  const days = useMemo(() => groupByDay(entries, checkIns), [entries, checkIns]);
  const visibleDays = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return days;
    return days.filter((d) =>
      d.entries.some(
        (e) =>
          e.text.toLowerCase().includes(q) ||
          e.analysis?.tags.some((t) => t.includes(q)) ||
          e.analysis?.components.some((c) => c.includes(q)),
      ),
    );
  }, [days, query]);

  const activeDay = days.find((d) => d.key === selected) ?? visibleDays[0] ?? days[0];

  if (!ready) return <div className="flex-1" />;

  return (
    <div className="flex min-h-0 flex-1">
      {/* Day list */}
      <aside
        className={`w-full shrink-0 flex-col border-r border-sand-200 bg-sand-25 md:flex md:w-80 lg:w-96 ${
          showDetailOnMobile ? 'hidden' : 'flex'
        }`}
      >
        <div className="border-b border-sand-200 p-3">
          <label htmlFor="journal-search" className="sr-only">
            Search journal
          </label>
          <input
            id="journal-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search meals, ingredients, tags"
            className="w-full rounded-lg border border-sand-200 bg-sand-50 px-3 py-2 text-sm outline-none placeholder:text-sand-400 focus:border-sand-400 focus:bg-sand-25"
          />
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {visibleDays.map((day) => {
            const active = day.key === activeDay?.key;
            const thumb = day.entries.flatMap((e) => e.attachments).find((a) => a.previewUrl);
            return (
              <li key={day.key}>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(day.key);
                    setShowDetailOnMobile(true);
                  }}
                  className={`flex w-full gap-3 border-b border-sand-100 px-4 py-3 text-left transition-colors ${
                    active ? 'bg-sand-100' : 'hover:bg-sand-50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold text-sand-900">{relativeDayLabel(day.key)}</span>
                      <span className="shrink-0 text-xs text-sand-500">
                        {day.entries.length} {day.entries.length === 1 ? 'entry' : 'entries'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-sm text-sand-600">
                      {day.entries.length
                        ? day.entries.map((e) => e.text || 'Photo').join(' · ')
                        : 'Nothing logged yet'}
                    </p>
                    {day.checkIn && (
                      <div className="mt-1.5 flex gap-3 text-xs text-sand-500">
                        <span>Skin {day.checkIn.skin}</span>
                        <span>Sleep {day.checkIn.sleep}</span>
                        <span>Energy {day.checkIn.energy}</span>
                      </div>
                    )}
                  </div>
                  {thumb && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumb.previewUrl}
                      alt=""
                      className="h-12 w-12 shrink-0 rounded-md object-cover"
                    />
                  )}
                </button>
              </li>
            );
          })}
          {visibleDays.length === 0 && (
            <li className="p-6 text-center text-sm text-sand-500">No entries match “{query}”.</li>
          )}
        </ul>
      </aside>

      {/* Day detail */}
      <section
        className={`min-h-0 flex-1 overflow-y-auto md:block ${showDetailOnMobile ? 'block' : 'hidden'}`}
      >
        {activeDay && (
          <DayDetail
            day={activeDay}
            showNutrition={showNutrition}
            onBack={() => setShowDetailOnMobile(false)}
          />
        )}
      </section>
    </div>
  );
}

function DayDetail({ day, showNutrition, onBack }: { day: Day; showNutrition: boolean; onBack: () => void }) {
  const totals = day.entries.reduce(
    (t, e) =>
      e.analysis
        ? {
            calories: t.calories + e.analysis.calories,
            protein: t.protein + e.analysis.protein,
            carbs: t.carbs + e.analysis.carbs,
            fat: t.fat + e.analysis.fat,
          }
        : t,
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
  const analyzedCount = day.entries.filter((e) => e.analysis).length;

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8">
      <button type="button" onClick={onBack} className="mb-4 text-sm text-sand-500 md:hidden">
        ← All days
      </button>

      <header>
        <p className="text-sm font-medium text-clay-700">{relativeDayLabel(day.key)}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{longDayLabel(day.key)}</h1>
      </header>

      <div className={`mt-6 grid gap-3 ${showNutrition ? 'sm:grid-cols-2' : ''}`}>
        <div className="rounded-xl border border-sand-200 bg-sand-25 p-4">
          <h2 className="text-xs font-medium uppercase tracking-wide text-sand-500">Check-in</h2>
          {day.checkIn ? (
            <dl className="mt-3 space-y-2">
              {(['skin', 'sleep', 'energy'] as Metric[]).map((m) => (
                <div key={m} className="flex items-center justify-between text-sm">
                  <dt className="capitalize text-sand-600">{m}</dt>
                  <dd className="flex items-center gap-2">
                    <Rating value={day.checkIn![m]} />
                    <span className="w-6 text-right tabular-nums text-sand-500">{day.checkIn![m]}/5</span>
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-3 text-sm text-sand-500">No check-in for this day yet.</p>
          )}
        </div>
        {showNutrition && (
          <div className="rounded-xl border border-sand-200 bg-sand-25 p-4">
            <h2 className="text-xs font-medium uppercase tracking-wide text-sand-500">Day totals</h2>
            {analyzedCount ? (
              <>
                <p className="mt-3 text-2xl font-semibold tabular-nums">
                  {totals.calories.toLocaleString()}{' '}
                  <span className="text-sm font-normal text-sand-500">kcal (est.)</span>
                </p>
                <p className="mt-1 text-sm tabular-nums text-sand-600">
                  {totals.protein}g protein · {totals.carbs}g carbs · {totals.fat}g fat
                </p>
                {analyzedCount < day.entries.length && (
                  <p className="mt-2 text-xs text-sand-500">
                    Excludes {day.entries.length - analyzedCount} unanalyzed{' '}
                    {day.entries.length - analyzedCount === 1 ? 'entry' : 'entries'}
                  </p>
                )}
              </>
            ) : (
              <p className="mt-3 text-sm text-sand-500">Totals appear once entries are analyzed.</p>
            )}
          </div>
        )}
      </div>

      <h2 className="mt-8 text-xs font-medium uppercase tracking-wide text-sand-500">Meals</h2>
      {day.entries.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-sand-300 p-8 text-center text-sm text-sand-500">
          Nothing logged yet.{' '}
          <Link href="/" className="font-medium text-sand-900 underline underline-offset-2">
            Log a meal
          </Link>
        </div>
      ) : (
        <ol className="mt-3 space-y-3">
          {day.entries.map((entry) => (
            <EntryCard key={entry.id} entry={entry} showNutrition={showNutrition} />
          ))}
        </ol>
      )}
    </div>
  );
}

function EntryCard({ entry, showNutrition }: { entry: JournalEntry; showNutrition: boolean }) {
  const a = entry.analysis;
  return (
    <li className="rounded-xl border border-sand-200 bg-sand-25 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <time dateTime={entry.eatenAt} className="text-xs font-medium text-sand-500">
            {timeLabel(entry.eatenAt)}
          </time>
          {entry.text && <p className="mt-1 whitespace-pre-wrap text-sand-900">{entry.text}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {entry.status === 'pending' ? (
            <span className="rounded-full bg-sand-100 px-2.5 py-1 text-xs font-medium text-sand-600">
              Awaiting analysis
            </span>
          ) : (
            <span className="rounded-full bg-clay-50 px-2.5 py-1 text-xs font-medium text-clay-700">
              {a?.confidence}% confidence
            </span>
          )}
          {entry.userAdded && (
            <button
              type="button"
              onClick={() => {
                if (confirm('Delete this entry?')) deleteEntry(entry.id);
              }}
              className="rounded-full px-2 py-1 text-xs text-sand-400 hover:bg-sand-100 hover:text-sand-700"
            >
              Delete
            </button>
          )}
        </div>
      </div>

      {entry.attachments.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {entry.attachments.map((att, i) => (
            <li key={`${att.name}-${i}`}>
              {att.previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={att.previewUrl} alt={att.name} className="h-32 w-32 rounded-lg object-cover" />
              ) : (
                <span className="inline-block rounded-lg bg-sand-100 px-3 py-2 text-xs text-sand-600">
                  📎 {att.name}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {a && (
        <>
          {showNutrition && (
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-sand-600">
              <span>
                <span className="font-semibold text-sand-900">{a.calories}</span> kcal
              </span>
              <span>{a.protein}g protein</span>
              <span>{a.carbs}g carbs</span>
              <span>{a.fat}g fat</span>
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {a.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-sand-200 px-2.5 py-0.5 text-xs text-sand-600"
              >
                {tag}
              </span>
            ))}
          </div>
        </>
      )}
    </li>
  );
}

function Rating({ value }: { value: number }) {
  return (
    <span className="flex gap-1" aria-hidden>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={`h-2 w-4 rounded-full ${n <= value ? 'bg-clay-500' : 'bg-sand-200'}`} />
      ))}
    </span>
  );
}
