'use client';

import { LOCAL_KEYS, clearLocalData, savePreferences, usePreferences } from 'app/_lib/preferences-store';

export function DisplaySettings() {
  const prefs = usePreferences();

  return (
    <Toggle
      label="Show calorie and macro estimates"
      description="Turn off to keep your journal about what you ate and how you felt, without the numbers."
      checked={prefs.showNutrition}
      disabled={!prefs.ready}
      onChange={(showNutrition) => savePreferences({ showNutrition })}
    />
  );
}

export function DataSettings() {
  function exportData() {
    const data = Object.fromEntries(
      LOCAL_KEYS.map((key) => [key, JSON.parse(localStorage.getItem(key) ?? 'null')]),
    );
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement('a'), {
      href: url,
      download: `bitelog-export-${new Date().toISOString().slice(0, 10)}.json`,
    });
    link.click();
    URL.revokeObjectURL(url);
  }

  function clear() {
    if (!confirm('Clear the meals and goals saved in this browser? Your account stays.')) return;
    clearLocalData();
    window.location.reload();
  }

  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={exportData}
        className="inline-flex h-10 items-center rounded-xl border border-sand-200 bg-sand-25 px-4 text-sm font-medium text-sand-800 hover:bg-sand-100"
      >
        Export as JSON
      </button>
      <button
        type="button"
        onClick={clear}
        className="inline-flex h-10 items-center rounded-xl px-4 text-sm font-medium text-sand-600 hover:bg-sand-100"
      >
        Clear browser data
      </button>
    </div>
  );
}

function Toggle({
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-6">
      <span>
        <span className="block text-sm font-medium text-sand-900">{label}</span>
        <span className="mt-0.5 block text-sm text-sand-500">{description}</span>
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="h-6 w-11 rounded-full bg-sand-300 transition-colors peer-checked:bg-clay-600 peer-focus-visible:ring-4 peer-focus-visible:ring-clay-100 peer-disabled:opacity-50" />
        <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-sand-25 shadow transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}
