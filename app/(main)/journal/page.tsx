'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { daysAgoKey, longDayLabel, relativeDayLabel, timeLabel } from 'app/_lib/dates';
import { canDelete, useJournal } from 'app/_lib/journal';
import { usePreferences } from 'app/_lib/preferences-store';
import type { CheckIn, FoodEntry, Metric } from 'app/_lib/types';

type Day = { key: string; entries: FoodEntry[]; checkIn?: CheckIn };

function groupByDay(entries: FoodEntry[], checkIns: CheckIn[]): Day[] {
  const byKey = new Map<string, Day>();
  byKey.set(daysAgoKey(0), { key: daysAgoKey(0), entries: [] }); // today is always listed
  for (const entry of entries) {
    const key = entry.localDate;
    if (!byKey.has(key)) byKey.set(key, { key, entries: [] });
    byKey.get(key)!.entries.push(entry);
  }
  for (const checkIn of checkIns) {
    const day = byKey.get(checkIn.date);
    if (day) day.checkIn = checkIn;
  }
  for (const day of byKey.values()) day.entries.sort((a, b) => a.eatenAt.localeCompare(b.eatenAt));
  return Array.from(byKey.values()).sort((a, b) => b.key.localeCompare(a.key));
}

const itemNames = (e: FoodEntry) => e.items.map((i) => i.name);
const title = (e: FoodEntry) => e.text || itemNames(e).join(', ') || 'Photo';

export default function JournalPage() {
  const { ready, entries, checkIns, error } = useJournal();
  const { showNutrition } = usePreferences();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [showDetailOnMobile, setShowDetailOnMobile] = useState(false);

  // /journal?day=YYYY-MM-DD (linked from the chat after saving) opens that day.
  useEffect(() => {
    const day = new URLSearchParams(window.location.search).get('day');
    if (day) {
      setSelected(day);
      setShowDetailOnMobile(true);
    }
  }, []);

  const days = useMemo(() => groupByDay(entries, checkIns), [entries, checkIns]);
  const visibleDays = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return days;
    return days.filter((d) =>
      d.entries.some(
        (e) =>
          e.text.toLowerCase().includes(q) ||
          e.tags.some((t) => t.includes(q)) ||
          itemNames(e).some((n) => n.toLowerCase().includes(q)),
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
          {error && <p className="mt-2 text-xs text-clay-700">{error}</p>}
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {visibleDays.map((day) => {
            const active = day.key === activeDay?.key;
            const thumb = day.entries.find((e) => e.photoUrl)?.photoUrl;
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
                      {day.entries.length ? day.entries.map(title).join(' · ') : 'Nothing logged yet'}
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
                    <img src={thumb} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover" />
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
      <section className={`min-h-0 flex-1 overflow-y-auto md:block ${showDetailOnMobile ? 'block' : 'hidden'}`}>
        {activeDay && (
          <DayDetail day={activeDay} showNutrition={showNutrition} onBack={() => setShowDetailOnMobile(false)} />
        )}
      </section>
    </div>
  );
}

function DayDetail({ day, showNutrition, onBack }: { day: Day; showNutrition: boolean; onBack: () => void }) {
  const withNutrition = day.entries.filter((e) => e.nutrition);
  const totals = withNutrition.reduce(
    (t, e) => ({
      calories: t.calories + e.nutrition!.calories,
      protein: t.protein + e.nutrition!.protein,
      carbs: t.carbs + e.nutrition!.carbs,
      fat: t.fat + e.nutrition!.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );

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
            <p className="mt-3 text-sm text-sand-500">No check-in for this day.</p>
          )}
        </div>
        {showNutrition && (
          <div className="rounded-xl border border-sand-200 bg-sand-25 p-4">
            <h2 className="text-xs font-medium uppercase tracking-wide text-sand-500">Day totals</h2>
            {withNutrition.length ? (
              <>
                <p className="mt-3 text-2xl font-semibold tabular-nums">
                  {Math.round(totals.calories).toLocaleString()}{' '}
                  <span className="text-sm font-normal text-sand-500">kcal (est.)</span>
                </p>
                <p className="mt-1 text-sm tabular-nums text-sand-600">
                  {Math.round(totals.protein)}g protein · {Math.round(totals.carbs)}g carbs · {Math.round(totals.fat)}g fat
                </p>
                {withNutrition.length < day.entries.length && (
                  <p className="mt-2 text-xs text-sand-500">
                    Excludes {day.entries.length - withNutrition.length} {day.entries.length - withNutrition.length === 1 ? 'entry' : 'entries'} without an estimate
                  </p>
                )}
              </>
            ) : (
              <p className="mt-3 text-sm text-sand-500">No nutrition estimates for this day.</p>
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

function EntryCard({ entry, showNutrition }: { entry: FoodEntry; showNutrition: boolean }) {
  const { mode, removeEntry } = useJournal();
  const n = entry.nutrition;
  const c = entry.confidence;
  const confidence = Math.round(((c.items + c.mealType + c.time + c.tags) / 4) * 100);

  return (
    <li className="rounded-xl border border-sand-200 bg-sand-25 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-sand-500">
            {entry.localTime ? timeLabel(entry.eatenAt) : 'Time not set'}
            {entry.mealType !== 'unknown' && <span className="capitalize"> · {entry.mealType}</span>}
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sand-900">{title(entry)}</p>
          {entry.text && entry.items.length > 0 && (
            <p className="mt-1 text-sm text-sand-500">
              {entry.items.map((i) => (i.quantity ? `${i.name} (${i.quantity})` : i.name)).join(' · ')}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {entry.needsReview ? (
            <span title={entry.reviewReason} className="rounded-full bg-honey/20 px-2.5 py-1 text-xs font-medium text-sand-800">
              Needs review
            </span>
          ) : (
            <span title="Average AI confidence across fields" className="rounded-full bg-clay-50 px-2.5 py-1 text-xs font-medium text-clay-700">
              {confidence}% confidence
            </span>
          )}
          {canDelete(mode, entry) && (
            <button
              type="button"
              onClick={() => {
                if (confirm('Delete this entry?')) removeEntry(entry.id).catch(() => alert('Could not delete. Try again.'));
              }}
              className="rounded-full px-2 py-1 text-xs text-sand-400 hover:bg-sand-100 hover:text-sand-700"
            >
              Delete
            </button>
          )}
        </div>
      </div>

      {entry.photoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={entry.photoUrl} alt="Meal photo" className="mt-3 h-32 w-32 rounded-lg object-cover" />
      )}

      {(entry.symptoms.length > 0 || entry.notes) && (
        <p className="mt-3 text-sm text-sand-600">
          {entry.symptoms.length > 0 && <>Felt: {entry.symptoms.join(', ')}. </>}
          {entry.notes}
        </p>
      )}

      {showNutrition && n && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-sand-600">
          <span>
            <span className="font-semibold text-sand-900">{Math.round(n.calories)}</span> kcal
          </span>
          <span>{Math.round(n.protein)}g protein</span>
          <span>{Math.round(n.carbs)}g carbs</span>
          <span>{Math.round(n.fat)}g fat</span>
        </div>
      )}
      {entry.tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {entry.tags.map((tag) => (
            <span key={tag} className="rounded-full border border-sand-200 px-2.5 py-0.5 text-xs text-sand-600">
              {tag}
            </span>
          ))}
        </div>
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
