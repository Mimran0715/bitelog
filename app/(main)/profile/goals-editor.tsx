'use client';

import { useEffect, useState } from 'react';
import { useJournal } from 'app/_lib/journal';
import type { Goal, Metric } from 'app/_lib/types';

const METRIC_LABELS: Record<Metric, string> = { skin: 'Skin', sleep: 'Sleep', energy: 'Energy' };
const METRIC_COLORS: Record<Metric, string> = { skin: 'bg-coral', sleep: 'bg-lavender', energy: 'bg-honey' };
const MAX_GOALS = 5;

const selectClass =
  'rounded-lg border border-sand-200 bg-sand-25 px-2 py-1.5 text-sm text-sand-800 outline-none focus:border-clay-500 focus:ring-4 focus:ring-clay-100';

function describe(goal: Pick<Goal, 'metric' | 'target'>) {
  return `${METRIC_LABELS[goal.metric]} rated ${goal.target} or higher`;
}

export function GoalsEditor() {
  const journal = useJournal();
  const [draft, setDraft] = useState<Goal[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (journal.ready && draft === null) setDraft(journal.goals);
  }, [journal.ready, journal.goals, draft]);

  const goals = draft ?? [];
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(journal.goals);

  function edit(id: string, patch: Partial<Goal>) {
    setSaved(false);
    setDraft(goals.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function add() {
    setSaved(false);
    const used = new Set(goals.map((g) => g.metric));
    const metric = (['skin', 'sleep', 'energy'] as Metric[]).find((m) => !used.has(m)) ?? 'energy';
    setDraft([
      ...goals,
      { id: `new-${crypto.randomUUID()}`, title: '', metric, target: 4, days: 14, description: '' },
    ]);
  }

  async function save() {
    const cleaned = goals.map((g) => ({
      ...g,
      title: g.title.trim() || `Better ${g.metric}`,
      description: describe(g),
    }));
    setSaving(true);
    setError(undefined);
    try {
      await journal.saveGoals(cleaned);
      setDraft(null); // reload from the server (new goals get real ids)
      setSaved(true);
    } catch {
      setError('Couldn’t save your goals. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-sand-200 bg-sand-25 p-5 sm:p-6">
      <h2 className="font-semibold">Goals</h2>
      <p className="mt-1 text-sm text-sand-500">
        What you’d like to feel better about. Analytics tracks how often your daily check-ins hit each goal.
      </p>

      <ul className="mt-5 space-y-3">
        {goals.map((goal) => (
          <li key={goal.id} className="rounded-xl border border-sand-200 bg-sand-50 p-3 sm:p-4">
            <div className="flex items-center gap-3">
              <span className={`h-8 w-1.5 shrink-0 rounded-full ${METRIC_COLORS[goal.metric]}`} aria-hidden />
              <label className="sr-only" htmlFor={`goal-title-${goal.id}`}>
                Goal name
              </label>
              <input
                id={`goal-title-${goal.id}`}
                value={goal.title}
                onChange={(e) => edit(goal.id, { title: e.target.value })}
                placeholder="Name this goal, e.g. Clear skin"
                maxLength={40}
                className="min-w-0 flex-1 bg-transparent text-base font-medium text-sand-900 outline-none placeholder:font-normal placeholder:text-sand-400"
              />
              <button
                type="button"
                onClick={() => {
                  setSaved(false);
                  setDraft(goals.filter((g) => g.id !== goal.id));
                }}
                className="shrink-0 rounded-lg px-2 py-1 text-xs text-sand-500 hover:bg-sand-100 hover:text-sand-800"
              >
                Remove
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 pl-[1.125rem] text-sm text-sand-600">
              <select
                aria-label="Metric"
                value={goal.metric}
                onChange={(e) => edit(goal.id, { metric: e.target.value as Metric })}
                className={selectClass}
              >
                {Object.entries(METRIC_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <span>rated</span>
              <select
                aria-label="Target rating"
                value={goal.target}
                onChange={(e) => edit(goal.id, { target: Number(e.target.value) })}
                className={selectClass}
              >
                {[3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}+
                  </option>
                ))}
              </select>
              <span>over the last</span>
              <select
                aria-label="Window"
                value={goal.days}
                onChange={(e) => edit(goal.id, { days: Number(e.target.value) })}
                className={selectClass}
              >
                {[7, 14, 30].map((n) => (
                  <option key={n} value={n}>
                    {n} days
                  </option>
                ))}
              </select>
            </div>
          </li>
        ))}
        {draft !== null && goals.length === 0 && (
          <li className="rounded-xl border border-dashed border-sand-300 p-6 text-center text-sm text-sand-500">
            No goals yet. Add one to see your progress in Analytics.
          </li>
        )}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={add}
          disabled={goals.length >= MAX_GOALS}
          className="inline-flex h-10 items-center rounded-xl border border-sand-200 bg-sand-25 px-4 text-sm font-medium text-sand-800 hover:bg-sand-100 disabled:opacity-50"
        >
          + Add goal
        </button>
        <button
          type="button"
          onClick={save}
          disabled={!dirty || saving}
          className="inline-flex h-10 items-center rounded-xl bg-sand-900 px-4 text-sm font-medium text-sand-25 hover:bg-sand-800 disabled:opacity-40"
        >
          {saving ? 'Saving…' : 'Save goals'}
        </button>
        <span role="status" className="text-sm text-[#46602a]">
          {saved && !dirty ? 'Saved.' : ''}
        </span>
        {error && (
          <span role="alert" className="text-sm text-clay-700">
            {error}
          </span>
        )}
      </div>
    </section>
  );
}
