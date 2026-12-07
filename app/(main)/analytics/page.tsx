'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { dayKey, daysAgoKey, fromDayKey } from 'app/_lib/dates';
import { useJournal } from 'app/_lib/journal-store';
import { usePreferences } from 'app/_lib/preferences-store';
import type { CheckIn, JournalEntry, Metric } from 'app/_lib/types';

const METRICS: { key: Metric; label: string; color: string }[] = [
  { key: 'skin', label: 'Skin', color: 'bg-coral' },
  { key: 'sleep', label: 'Sleep', color: 'bg-lavender' },
  { key: 'energy', label: 'Energy', color: 'bg-honey' },
];

const TREND_DAYS = 14;

const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Day keys for `count` days ending `offset` days ago, oldest first. */
function dayRange(count: number, offset = 0): string[] {
  return Array.from({ length: count }, (_, i) => daysAgoKey(offset + count - 1 - i));
}

function entriesIn(entries: JournalEntry[], keys: string[]) {
  const set = new Set(keys);
  return entries.filter((e) => set.has(dayKey(new Date(e.eatenAt))));
}

function checkInsIn(checkIns: CheckIn[], keys: string[]) {
  const set = new Set(keys);
  return checkIns.filter((c) => set.has(c.day));
}

/**
 * Compare a check-in metric on days with vs without a meal tag.
 * Computed in code; phrased as an observation, not a conclusion.
 */
function observation(entries: JournalEntry[], checkIns: CheckIn[], tag: string, metric: Metric) {
  const taggedDays = new Set(
    entries.filter((e) => e.analysis?.tags.includes(tag)).map((e) => dayKey(new Date(e.eatenAt))),
  );
  const withTag = checkIns.filter((c) => taggedDays.has(c.day)).map((c) => c[metric]);
  const without = checkIns.filter((c) => !taggedDays.has(c.day)).map((c) => c[metric]);
  if (withTag.length < 2 || without.length < 2) return null;
  const a = average(withTag)!;
  const b = average(without)!;
  return { tag, metric, withTag: a, without: b, diff: a - b, n: withTag.length };
}

export default function AnalyticsPage() {
  const { ready, entries, checkIns } = useJournal();
  const { ready: prefsReady, goals, showNutrition } = usePreferences();

  const stats = useMemo(() => {
    const thisWeek = dayRange(7);
    const lastWeek = dayRange(7, 7);
    const meals = entriesIn(entries, thisWeek);
    const prevMeals = entriesIn(entries, lastWeek);
    const analyzed = meals.filter((e) => e.analysis);
    const loggedDays = new Set(meals.map((e) => dayKey(new Date(e.eatenAt)))).size;
    const recent = checkInsIn(checkIns, thisWeek);
    const prior = checkInsIn(checkIns, lastWeek);
    const metricAvg = (list: CheckIn[], m: Metric) => average(list.map((c) => c[m]));

    const trendDays = dayRange(TREND_DAYS);
    const checkInByDay = new Map(checkIns.map((c) => [c.day, c]));

    const tagCounts = new Map<string, number>();
    for (const e of entriesIn(entries, trendDays)) {
      for (const t of e.analysis?.tags ?? []) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
    }
    const topTags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const observations = [
      observation(entries, checkIns, 'late meal', 'sleep'),
      observation(entries, checkIns, 'high protein', 'energy'),
      observation(entries, checkIns, 'added sugar', 'skin'),
      observation(entries, checkIns, 'high sodium', 'skin'),
    ].filter((o): o is NonNullable<typeof o> => o !== null && Math.abs(o.diff) >= 0.3);

    return {
      meals: meals.length,
      mealsDelta: meals.length - prevMeals.length,
      loggedDays,
      avgProtein: average(analyzed.map((e) => e.analysis!.protein)),
      avgCalories: average(
        thisWeek
          .map((k) => entriesIn(analyzed, [k]).reduce((sum, e) => sum + e.analysis!.calories, 0))
          .filter((n) => n > 0),
      ),
      metrics: METRICS.map((m) => ({
        ...m,
        avg: metricAvg(recent, m.key),
        delta:
          metricAvg(recent, m.key) !== null && metricAvg(prior, m.key) !== null
            ? metricAvg(recent, m.key)! - metricAvg(prior, m.key)!
            : null,
      })),
      trendDays,
      checkInByDay,
      topTags,
      observations,
    };
  }, [entries, checkIns]);

  if (!ready || !prefsReady) return <div className="flex-1" />;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <header>
        <p className="text-sm font-medium text-clay-700">Analytics</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Your last 7 days</h1>
      </header>

      {/* Stat tiles */}
      <section
        className={`mt-6 grid grid-cols-2 gap-3 ${showNutrition ? 'lg:grid-cols-6' : 'lg:grid-cols-5'}`}
      >
        <Tile
          label="Meals logged"
          value={String(stats.meals)}
          note={signed(stats.mealsDelta, 0, 'vs prior week')}
        />
        <Tile label="Days logged" value={`${stats.loggedDays}/7`} note="days with an entry" />
        {showNutrition && (
          <Tile
            label="Avg calories"
            value={stats.avgCalories === null ? '–' : Math.round(stats.avgCalories).toLocaleString()}
            note="per day (est.)"
          />
        )}
        {stats.metrics.map((m) => (
          <Tile
            key={m.key}
            label={`Avg ${m.label.toLowerCase()}`}
            value={m.avg === null ? '–' : m.avg.toFixed(1)}
            suffix="/5"
            note={m.delta === null ? 'no prior data' : signed(m.delta, 1, 'vs prior week')}
            accent={m.color}
          />
        ))}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        {/* Goals */}
        <section className="rounded-2xl border border-sand-200 bg-sand-25 p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-semibold">Goals</h2>
            <Link href="/profile" className="text-sm font-medium text-clay-700 hover:underline">
              Edit
            </Link>
          </div>
          {goals.length === 0 && (
            <p className="mt-4 text-sm text-sand-500">
              No goals yet.{' '}
              <Link href="/profile" className="font-medium text-clay-700 hover:underline">
                Add one in your profile
              </Link>
            </p>
          )}
          <ul className="mt-4 space-y-5">
            {goals.map((goal) => {
              const keys = dayRange(goal.days, 1); // completed days only
              const met = keys.map((k) => {
                const c = stats.checkInByDay.get(k);
                return c ? c[goal.metric] >= goal.target : null;
              });
              const hits = met.filter(Boolean).length;
              const pct = Math.round((hits / goal.days) * 100);
              const color = METRICS.find((m) => m.key === goal.metric)!.color;
              return (
                <li key={goal.id}>
                  <div className="flex items-baseline justify-between gap-3">
                    <div>
                      <h3 className="font-medium">{goal.title}</h3>
                      <p className="text-sm text-sand-500">
                        {goal.description}, last {goal.days} days
                      </p>
                    </div>
                    <span className="shrink-0 text-sm tabular-nums text-sand-600">
                      <span className="font-semibold text-sand-900">{hits}</span>/{goal.days} days · {pct}%
                    </span>
                  </div>
                  <div className="mt-2 flex gap-1">
                    {met.map((ok, i) => (
                      <span
                        key={keys[i]}
                        title={`${fromDayKey(keys[i]).toLocaleDateString()}: ${
                          ok === null ? 'no check-in' : ok ? 'met' : 'missed'
                        }`}
                        className={`h-3 flex-1 rounded-sm ${ok ? color : ok === null ? 'bg-sand-100' : 'bg-sand-200'}`}
                      />
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Observations */}
        <section className="rounded-2xl border border-sand-200 bg-sand-25 p-5">
          <h2 className="font-semibold">Patterns we’re noticing</h2>
          <p className="mt-1 text-xs text-sand-500">
            Based on a few weeks of your own data. These are observations, not medical advice.
          </p>
          {stats.observations.length ? (
            <ul className="mt-4 space-y-3">
              {stats.observations.map((o) => (
                <li
                  key={`${o.tag}-${o.metric}`}
                  className="rounded-xl bg-sand-50 p-3 text-sm leading-6 text-sand-700"
                >
                  On days with <strong className="font-medium text-sand-900">{o.tag}</strong> meals, your{' '}
                  {o.metric} averaged{' '}
                  <strong className="font-medium text-sand-900">{o.withTag.toFixed(1)}</strong> vs{' '}
                  {o.without.toFixed(1)} on other days ({o.n} days).
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-sand-500">
              Keep logging. Patterns show up after a couple of weeks.
            </p>
          )}
        </section>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        {/* Check-in trends */}
        <section className="rounded-2xl border border-sand-200 bg-sand-25 p-5">
          <h2 className="font-semibold">Check-ins, last {TREND_DAYS} days</h2>
          <div className="mt-4 space-y-5">
            {METRICS.map((m) => (
              <div key={m.key}>
                <div className="text-sm font-medium text-sand-600">{m.label}</div>
                <div className="mt-2 flex h-16 items-end gap-1">
                  {stats.trendDays.map((k) => {
                    const v = stats.checkInByDay.get(k)?.[m.key];
                    return (
                      <div
                        key={k}
                        title={`${fromDayKey(k).toLocaleDateString()}: ${v ?? 'no check-in'}`}
                        className="flex h-full flex-1 items-end rounded-sm bg-sand-50"
                      >
                        {v !== undefined && (
                          <div
                            className={`w-full rounded-sm ${m.color}`}
                            style={{ height: `${(v / 5) * 100}%` }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="flex justify-between text-xs text-sand-400">
              <span>
                {fromDayKey(stats.trendDays[0]).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                })}
              </span>
              <span>Today</span>
            </div>
          </div>
        </section>

        {/* Tags */}
        <section className="rounded-2xl border border-sand-200 bg-sand-25 p-5">
          <h2 className="font-semibold">What you’ve been eating</h2>
          <p className="mt-1 text-xs text-sand-500">Most common meal tags, last {TREND_DAYS} days</p>
          <ul className="mt-4 space-y-3">
            {stats.topTags.map(([tag, count]) => (
              <li key={tag} className="grid grid-cols-[7rem_1fr_2rem] items-center gap-3 text-sm">
                <span className="truncate text-sand-700">{tag}</span>
                <span className="h-2 rounded-full bg-sand-100">
                  <span
                    className="block h-full rounded-full bg-clay-500"
                    style={{ width: `${(count / stats.topTags[0][1]) * 100}%` }}
                  />
                </span>
                <span className="text-right tabular-nums text-sand-500">{count}</span>
              </li>
            ))}
          </ul>
          {showNutrition && (
            <p className="mt-4 text-sm text-sand-500">
              Avg protein per analyzed meal:{' '}
              <span className="font-medium text-sand-900">
                {stats.avgProtein === null ? '–' : `${Math.round(stats.avgProtein)}g`}
              </span>
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

function signed(n: number, digits: number, suffix: string) {
  const rounded = Number(n.toFixed(digits));
  if (rounded === 0) return `Same as prior week`;
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(digits)} ${suffix}`;
}

function Tile({
  label,
  value,
  suffix,
  note,
  accent = 'bg-sand-300',
}: {
  label: string;
  value: string;
  suffix?: string;
  note: string;
  accent?: string;
}) {
  return (
    <div className="rounded-2xl border border-sand-200 bg-sand-25 p-4">
      <div className={`mb-3 h-1 w-8 rounded-full ${accent}`} />
      <div className="text-sm text-sand-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">
        {value}
        {suffix && <span className="text-sm font-normal text-sand-400">{suffix}</span>}
      </div>
      <div className="mt-1 text-xs text-sand-500">{note}</div>
    </div>
  );
}
