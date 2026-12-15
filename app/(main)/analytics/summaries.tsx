'use client';

import { useEffect, useState } from 'react';
import { DISCLAIMER } from 'backend/src/shared/schema';
import { fromDayKey } from 'app/_lib/dates';
import { useJournal } from 'app/_lib/journal';
import type { PeriodSummary } from 'app/_lib/types';

// The daily and weekly summaries written by the scheduled job (EventBridge
// Scheduler -> Lambda). This only reads them; nothing here calls the model.

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; daily: PeriodSummary[]; weekly: PeriodSummary[] };

const shortDay = (key: string) =>
  fromDayKey(key).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

export function Summaries() {
  const { api } = useJournal();
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    api
      .listSummaries()
      .then((res) => !cancelled && setState({ status: 'ready', ...res }))
      .catch(() => !cancelled && setState({ status: 'error' }));
    return () => {
      cancelled = true;
    };
  }, [api]);

  if (state.status === 'loading') return <section className="mt-6 h-28 animate-pulse rounded-2xl bg-sand-100" />;
  if (state.status === 'error') {
    return <p className="mt-6 text-sm text-sand-500">Summaries couldn’t be loaded right now.</p>;
  }

  const weekly = state.weekly[0];
  const daily = state.daily[0];
  const older = [...state.daily.slice(1), ...state.weekly.slice(1)].sort((a, b) => b.to.localeCompare(a.to));

  if (!weekly && !daily) {
    return (
      <section className="mt-6 rounded-2xl border border-dashed border-sand-300 p-5 text-sm text-sand-500">
        Your summaries will appear here. Every morning BiteLog writes a recap of the day before, and a weekly one on
        Mondays, once you’ve logged something.
      </section>
    );
  }

  return (
    <section className="mt-6">
      <div className="grid gap-3 lg:grid-cols-2">
        {weekly && <SummaryCard summary={weekly} title="This week" />}
        {daily && <SummaryCard summary={daily} title="Yesterday" />}
      </div>
      {older.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-sand-500 hover:text-sand-800">Earlier summaries ({older.length})</summary>
          <ol className="mt-2 space-y-2">
            {older.map((s) => (
              <li key={`${s.period}-${s.to}`} className="rounded-xl border border-sand-200 bg-sand-25 px-4 py-3">
                <p className="text-xs font-medium text-sand-500">{rangeLabel(s)}</p>
                <p className="mt-1 text-sand-800">{s.text}</p>
              </li>
            ))}
          </ol>
        </details>
      )}
      <p className="mt-2 text-xs text-sand-400">{DISCLAIMER}</p>
    </section>
  );
}

function rangeLabel(s: PeriodSummary) {
  return s.period === 'daily' ? shortDay(s.to) : `Week of ${shortDay(s.from)} – ${shortDay(s.to)}`;
}

function SummaryCard({ summary, title }: { summary: PeriodSummary; title: string }) {
  const byModel = summary.source === 'model' && summary.modelId !== 'mock';
  return (
    <article className="rounded-2xl border border-sand-200 bg-sand-25 p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">{title}</h2>
        <span className="text-xs text-sand-500">{rangeLabel(summary)}</span>
      </div>
      <p className="mt-3 leading-relaxed text-sand-800">{summary.text}</p>
      <p className="mt-3 text-xs text-sand-400" title={`Model: ${summary.modelId}`}>
        {byModel ? 'Written by AI from your logs' : 'Automatic summary of your logs'}
      </p>
    </article>
  );
}
