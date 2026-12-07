'use client';

import { useEffect, useState } from 'react';
import { seedCheckIns, seedEntries } from './mock-data';
import type { CheckIn, JournalEntry } from './types';

// Prototype persistence: user-logged entries live in localStorage and are
// merged with generated seed data. Swap for the `/food-entries` API later.

const STORAGE_KEY = 'bitelog.entries.v1';
const listeners = new Set<() => void>();

function readStored(): JournalEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as JournalEntry[]) : [];
  } catch {
    return [];
  }
}

function writeStored(entries: JournalEntry[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  listeners.forEach((notify) => notify());
}

/** Throws if storage is full (e.g. too many photos). */
export function addEntry(entry: JournalEntry) {
  writeStored([entry, ...readStored()]);
}

export function deleteEntry(id: string) {
  writeStored(readStored().filter((e) => e.id !== id));
}

type JournalState = {
  /** False until loaded in the browser; dates depend on the local timezone. */
  ready: boolean;
  /** Newest first. */
  entries: JournalEntry[];
  checkIns: CheckIn[];
};

function load(): JournalState {
  const now = new Date();
  const entries = [...readStored(), ...seedEntries(now)].sort((a, b) =>
    b.eatenAt.localeCompare(a.eatenAt),
  );
  return { ready: true, entries, checkIns: seedCheckIns(now) };
}

export function useJournal(): JournalState {
  const [state, setState] = useState<JournalState>({ ready: false, entries: [], checkIns: [] });

  useEffect(() => {
    const refresh = () => setState(load());
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) refresh();
    };
    refresh();
    listeners.add(refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return state;
}
