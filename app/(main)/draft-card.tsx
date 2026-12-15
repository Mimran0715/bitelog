'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ApiError } from 'app/_lib/api';
import type { Draft, FoodEntry, MealType } from 'app/_lib/types';

// The confirmation card shown when the model calls log_entry. Every field is
// editable, each shows the model's confidence, and nothing is saved until the
// user presses Save. Editing a field marks it as confirmed (confidence 1).

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack', 'drink', 'unknown'];
type ConfidenceKey = keyof Draft['confidence'];

const inputClass =
  'block w-full rounded-lg border border-sand-200 bg-sand-25 px-2.5 py-1.5 text-sm text-sand-900 outline-none placeholder:text-sand-400 focus:border-clay-500 focus:ring-4 focus:ring-clay-100';

const listToText = (xs: string[]) => xs.join(', ');
const textToList = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);

function itemsToText(items: Draft['items']) {
  return items.map((i) => (i.quantity ? `${i.name} (${i.quantity})` : i.name)).join(', ');
}

function textToItems(s: string): Draft['items'] {
  return s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((part) => {
      const m = /^(.*?)\s*\(([^)]*)\)$/.exec(part);
      return m ? { name: m[1].trim(), quantity: m[2].trim() || undefined } : { name: part };
    });
}

type Form = {
  items: string;
  mealType: MealType;
  localDate: string;
  localTime: string;
  tags: string;
  symptoms: string;
  notes: string;
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
};

function toForm(d: Draft): Form {
  const n = d.nutrition;
  return {
    items: itemsToText(d.items),
    mealType: d.mealType,
    localDate: d.localDate,
    localTime: d.localTime ?? '',
    tags: listToText(d.tags),
    symptoms: listToText(d.symptoms),
    notes: d.notes ?? '',
    calories: n ? String(n.calories) : '',
    protein: n ? String(n.protein) : '',
    carbs: n ? String(n.carbs) : '',
    fat: n ? String(n.fat) : '',
  };
}

/** Which confidence group each form field belongs to. */
const GROUP: Partial<Record<keyof Form, ConfidenceKey>> = {
  items: 'items',
  mealType: 'mealType',
  localDate: 'time',
  localTime: 'time',
  tags: 'tags',
  calories: 'nutrition',
  protein: 'nutrition',
  carbs: 'nutrition',
  fat: 'nutrition',
};

export function DraftCard({
  draft,
  photoUrl,
  showNutrition,
  demo,
  onSave,
}: {
  draft: Draft;
  photoUrl?: string;
  showNutrition: boolean;
  demo: boolean;
  onSave: (draft: Draft) => Promise<FoodEntry>;
}) {
  const [form, setForm] = useState<Form>(() => toForm(draft));
  const [edited, setEdited] = useState<Set<ConfidenceKey>>(new Set());
  const [status, setStatus] = useState<'editing' | 'saving' | 'saved' | 'discarded'>('editing');
  const [error, setError] = useState<string>();

  const set = (key: keyof Form) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    const group = GROUP[key];
    if (group) setEdited((e) => new Set(e).add(group));
  };

  function build(): Draft | string {
    const items = textToItems(form.items);
    if (items.length === 0 && !draft.text.trim()) return 'Add at least one food or drink.';
    if (!form.localDate) return 'Pick a date.';

    const numbers = [form.calories, form.protein, form.carbs, form.fat];
    const filled = numbers.filter((x) => x.trim() !== '');
    if (filled.length > 0 && filled.length < 4) return 'Fill in all four nutrition numbers, or clear them.';
    if (filled.some((x) => !(Number(x) >= 0))) return 'Nutrition numbers must be zero or more.';
    const [calories, protein, carbs, fat] = numbers.map(Number);

    const confidence = { ...draft.confidence };
    edited.forEach((k) => (confidence[k] = 1)); // confirmed by the user

    return {
      ...draft,
      items,
      mealType: form.mealType,
      localDate: form.localDate,
      localTime: form.localTime || null,
      tags: textToList(form.tags),
      symptoms: textToList(form.symptoms),
      notes: form.notes.trim() || null,
      nutrition: filled.length === 4 ? { calories, protein, carbs, fat } : null,
      confidence,
    };
  }

  async function save() {
    const next = build();
    if (typeof next === 'string') return setError(next);
    setStatus('saving');
    setError(undefined);
    try {
      await onSave(next);
      setStatus('saved');
    } catch (err) {
      const details = err instanceof ApiError && err.details?.length ? `: ${err.details.map((d) => `${d.path} ${d.message}`).join('; ')}` : '';
      setError(`${err instanceof Error ? err.message : 'Could not save'}${details}`);
      setStatus('editing');
    }
  }

  if (status === 'saved') {
    return (
      <p className="mt-2 rounded-xl bg-[#eef3e6] px-3.5 py-2.5 text-sm text-[#46602a]">
        Saved{demo ? ' (in this tab only)' : ''}.{' '}
        <Link href={`/journal?day=${form.localDate}`} className="font-medium underline underline-offset-2">
          View in journal
        </Link>
      </p>
    );
  }
  if (status === 'discarded') return <p className="mt-2 text-sm text-sand-500">Discarded. Nothing was saved.</p>;

  const conf = (key: ConfidenceKey) => (edited.has(key) ? null : draft.confidence[key]);

  return (
    <div className="mt-2 rounded-2xl border border-sand-200 bg-sand-25 p-4 shadow-sm">
      <div className="flex items-start gap-3">
        {photoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
        )}
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-sand-500">Check before saving</p>
          {draft.text && <p className="mt-0.5 truncate text-sm text-sand-600">“{draft.text}”</p>}
        </div>
      </div>

      {draft.needsReview && (
        <p className="mt-3 rounded-lg bg-honey/15 px-3 py-2 text-sm text-sand-800">
          {draft.reviewReason ?? 'Please check these details.'}
        </p>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Labeled label="What you had" confidence={conf('items')} className="sm:col-span-2" hint='Separate with commas. Quantity in brackets, e.g. "ramen (1 bowl)"'>
          <input value={form.items} onChange={(e) => set('items')(e.target.value)} className={inputClass} placeholder="ramen (1 bowl), soft egg" />
        </Labeled>
        <Labeled label="Meal" confidence={conf('mealType')}>
          <select value={form.mealType} onChange={(e) => set('mealType')(e.target.value)} className={inputClass}>
            {MEAL_TYPES.map((t) => (
              <option key={t} value={t}>
                {t === 'unknown' ? 'Not sure' : t[0].toUpperCase() + t.slice(1)}
              </option>
            ))}
          </select>
        </Labeled>
        <Labeled label="When" confidence={conf('time')}>
          <div className="flex gap-2">
            <input type="date" value={form.localDate} onChange={(e) => set('localDate')(e.target.value)} className={inputClass} required />
            <input type="time" value={form.localTime} onChange={(e) => set('localTime')(e.target.value)} className={inputClass} />
          </div>
        </Labeled>
        <Labeled label="Tags" confidence={conf('tags')} className="sm:col-span-2">
          <input value={form.tags} onChange={(e) => set('tags')(e.target.value)} className={inputClass} placeholder="dairy, gluten, caffeine" />
        </Labeled>
        <Labeled label="Symptoms or feelings">
          <input value={form.symptoms} onChange={(e) => set('symptoms')(e.target.value)} className={inputClass} placeholder="bloating, tired" />
        </Labeled>
        <Labeled label="Notes">
          <input value={form.notes} onChange={(e) => set('notes')(e.target.value)} className={inputClass} />
        </Labeled>
        {showNutrition && (
          <Labeled label="Nutrition estimate" confidence={conf('nutrition')} className="sm:col-span-2">
            <div className="grid grid-cols-4 gap-2">
              {(['calories', 'protein', 'carbs', 'fat'] as const).map((k) => (
                <label key={k} className="text-xs text-sand-500">
                  <input
                    inputMode="decimal"
                    value={form[k]}
                    onChange={(e) => set(k)(e.target.value)}
                    className={inputClass}
                    aria-label={k}
                  />
                  <span className="mt-0.5 block">{k === 'calories' ? 'kcal' : `${k} (g)`}</span>
                </label>
              ))}
            </div>
          </Labeled>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-clay-50 px-3 py-2 text-sm text-clay-700">
          {error}
        </p>
      )}

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={save}
          disabled={status === 'saving'}
          className="inline-flex h-9 items-center rounded-xl bg-clay-600 px-4 text-sm font-medium text-sand-25 hover:bg-clay-700 disabled:opacity-60"
        >
          {status === 'saving' ? 'Saving…' : 'Save to journal'}
        </button>
        <button
          type="button"
          onClick={() => setStatus('discarded')}
          className="inline-flex h-9 items-center rounded-xl px-3 text-sm font-medium text-sand-600 hover:bg-sand-100"
        >
          Discard
        </button>
      </div>
    </div>
  );
}

function Labeled({
  label,
  confidence,
  hint,
  className = '',
  children,
}: {
  label: string;
  /** null = edited by the user, undefined = no confidence for this field. */
  confidence?: number | null;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-sand-700">{label}</span>
        {confidence === null ? (
          <span className="text-[11px] text-sand-400">edited</span>
        ) : confidence !== undefined ? (
          <ConfidenceBadge value={confidence} />
        ) : null}
      </div>
      {children}
      {hint && <p className="mt-1 text-[11px] text-sand-400">{hint}</p>}
    </div>
  );
}

function ConfidenceBadge({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const low = value < 0.5;
  return (
    <span
      title="How sure the AI is about this field"
      className={`rounded-full px-1.5 py-px text-[11px] tabular-nums ${low ? 'bg-honey/20 text-sand-800' : 'text-sand-400'}`}
    >
      {low ? `guess · ${pct}%` : `${pct}%`}
    </span>
  );
}
