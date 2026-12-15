'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { LATE_MEAL_FROM } from 'backend/src/shared/tags';
import { ApiError, createApi, type Api, type Mode } from './api';
import { useAuth } from './auth';
import { daysAgoKey } from './dates';
import type { CheckIn, Draft, FoodEntry, Goal } from './types';

// One place that loads the journal (entries, check-ins, goals) from the API
// and shares it with every page. Signed in: your data through the private API.
// Signed out: the public demo's sample data. Anything a demo visitor saves is
// kept in this browser tab only (sessionStorage) and never sent to the server.

/** How far back pages show data. The API allows up to 92 days per request. */
export const HISTORY_DAYS = 90;
const DEMO_SAVED_KEY = 'bitelog.demo.saved';

type Journal = {
  ready: boolean;
  mode: Mode;
  api: Api;
  /** Newest first. */
  entries: FoodEntry[];
  checkIns: CheckIn[];
  goals: Goal[];
  error: string | null;
  reload(): Promise<void>;
  saveDraft(draft: Draft): Promise<FoodEntry>;
  removeEntry(id: string): Promise<void>;
  /** Replace the goal list; goals whose id starts with "new-" are created. */
  saveGoals(goals: Goal[]): Promise<void>;
};

const JournalContext = createContext<Journal | null>(null);

function readDemoSaved(): FoodEntry[] {
  try {
    return JSON.parse(sessionStorage.getItem(DEMO_SAVED_KEY) ?? '[]');
  } catch {
    return [];
  }
}

/** Demo saves never reach the server, so build the entry the way the API would. */
function demoEntry(draft: Draft): FoodEntry {
  const eatenAt = new Date(`${draft.localDate}T${draft.localTime ?? '12:00'}:00`);
  const tags = draft.tags.filter((t) => t !== 'late meal');
  if (draft.localTime && draft.localTime >= LATE_MEAL_FROM) tags.push('late meal');
  return {
    ...draft,
    tags,
    id: `demo-${eatenAt.getTime()}-${Math.random().toString(16).slice(2, 8)}`,
    eatenAt: eatenAt.toISOString(),
    createdAt: new Date().toISOString(),
  };
}

const newestFirst = (a: FoodEntry, b: FoodEntry) => b.eatenAt.localeCompare(a.eatenAt);

export function JournalProvider({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const mode: Mode = auth.status === 'signedIn' ? 'user' : 'demo';
  const { getToken } = auth;
  const api = useMemo(() => createApi(mode, getToken), [mode, getToken]);

  const [data, setData] = useState({ entries: [] as FoodEntry[], checkIns: [] as CheckIn[], goals: [] as Goal[] });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const from = daysAgoKey(HISTORY_DAYS - 1);
    const to = daysAgoKey(0);
    try {
      const [entries, checkIns, goals] = await Promise.all([
        api.listEntries(from, to),
        api.listCheckIns(from, to),
        api.listGoals(),
      ]);
      const all = mode === 'demo' ? [...entries, ...readDemoSaved()] : entries;
      setData({ entries: all.sort(newestFirst), checkIns, goals });
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Couldn’t load your journal.');
    } finally {
      setReady(true);
    }
  }, [api, mode]);

  useEffect(() => {
    if (auth.status === 'loading') return;
    setReady(false);
    reload();
  }, [auth.status, reload]);

  const value = useMemo<Journal>(
    () => ({
      ready,
      mode,
      api,
      error,
      ...data,
      reload,

      async saveDraft(draft) {
        if (mode === 'demo') {
          const entry = demoEntry(draft);
          sessionStorage.setItem(DEMO_SAVED_KEY, JSON.stringify([entry, ...readDemoSaved()]));
          setData((d) => ({ ...d, entries: [entry, ...d.entries].sort(newestFirst) }));
          return entry;
        }
        const entry = await api.saveEntry(draft);
        await reload(); // picks up the presigned photo URL too
        return entry;
      },

      async removeEntry(id) {
        if (mode === 'demo') {
          sessionStorage.setItem(DEMO_SAVED_KEY, JSON.stringify(readDemoSaved().filter((e) => e.id !== id)));
        } else {
          await api.deleteEntry(id);
        }
        setData((d) => ({ ...d, entries: d.entries.filter((e) => e.id !== id) }));
      },

      async saveGoals(next) {
        const keep = new Set(next.map((g) => g.id));
        const before = new Map(data.goals.map((g) => [g.id, g]));
        await Promise.all([
          ...data.goals.filter((g) => !keep.has(g.id)).map((g) => api.deleteGoal(g.id)),
          ...next.map(({ id, ...goal }) => {
            if (id.startsWith('new-')) return api.createGoal(goal);
            const old = before.get(id);
            return old && JSON.stringify(old) === JSON.stringify({ id, ...goal }) ? null : api.updateGoal({ id, ...goal });
          }),
        ]);
        await reload();
      },
    }),
    [ready, mode, api, error, data, reload],
  );

  return <JournalContext.Provider value={value}>{children}</JournalContext.Provider>;
}

export function useJournal() {
  const ctx = useContext(JournalContext);
  if (!ctx) throw new Error('useJournal must be used inside <JournalProvider>');
  return ctx;
}

/** Entries a visitor saved in the demo can be deleted; the sample data can't. */
export const canDelete = (mode: Mode, entry: FoodEntry) => mode === 'user' || entry.id.startsWith('demo-');
