'use client';

import { useEffect, useState } from 'react';
import { goals as defaultGoals } from './mock-data';
import type { Goal } from './types';

// Prototype persistence for per-browser preferences. Move to the backend
// (`/goals`, profile item) along with journal entries.

export type Preferences = {
  goals: Goal[];
  /** Show calorie and macro estimates in the journal and analytics. */
  showNutrition: boolean;
};

const STORAGE_KEY = 'bitelog.preferences.v1';
const DEFAULTS: Preferences = { goals: defaultGoals, showNutrition: true };
const listeners = new Set<() => void>();

function read(): Preferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Preferences>) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

export function savePreferences(patch: Partial<Preferences>) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...read(), ...patch }));
  listeners.forEach((notify) => notify());
}

export function usePreferences(): Preferences & { ready: boolean } {
  const [state, setState] = useState({ ...DEFAULTS, ready: false });

  useEffect(() => {
    const refresh = () => setState({ ...read(), ready: true });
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

/** Keys this app stores in the browser, for export and reset. */
export const LOCAL_KEYS = ['bitelog.entries.v1', STORAGE_KEY];

export function clearLocalData() {
  // Callers reload or navigate afterwards so every store re-reads.
  LOCAL_KEYS.forEach((key) => localStorage.removeItem(key));
}
