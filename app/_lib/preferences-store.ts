'use client';

import { useEffect, useState } from 'react';

// Display preferences, kept in this browser (they're about how this device
// shows data, so they don't need the server). Goals moved to the API.

export type Preferences = {
  /** Show calorie and macro estimates in the journal, chat and analytics. */
  showNutrition: boolean;
};

const STORAGE_KEY = 'bitelog.preferences.v2';
const DEFAULTS: Preferences = { showNutrition: true };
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
