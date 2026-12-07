import { dayKey } from './dates';
import type { Analysis, CheckIn, Goal, JournalEntry } from './types';

// Placeholder data until the backend in `BiteLog Design Doc.md` exists.
// Generated relative to "now" so the journal always shows recent days.

type MealTemplate = { text: string; at: [number, number]; analysis: Analysis };

const meal = (
  text: string,
  at: [number, number],
  [calories, protein, carbs, fat]: [number, number, number, number],
  components: string[],
  tags: string[],
  confidence = 90,
): MealTemplate => ({
  text,
  at,
  analysis: { calories, protein, carbs, fat, components, tags, confidence },
});

const breakfasts = [
  meal('Greek yogurt with blueberries, granola and a drizzle of honey', [8, 30], [410, 27, 46, 13], ['greek yogurt', 'blueberries', 'granola', 'honey'], ['breakfast', 'fiber'], 91),
  meal('Oatmeal with banana and peanut butter', [8, 0], [450, 15, 62, 16], ['oats', 'banana', 'peanut butter'], ['breakfast', 'fiber'], 93),
  meal('Two scrambled eggs on sourdough toast, black coffee', [9, 0], [420, 22, 34, 20], ['eggs', 'sourdough', 'coffee'], ['breakfast', 'high protein', 'caffeine'], 89),
];

const lunches = [
  meal('Salmon rice bowl with avocado, cucumber and sesame dressing', [12, 35], [620, 42, 58, 24], ['salmon', 'brown rice', 'avocado', 'cucumber'], ['high protein', 'omega-3'], 94),
  meal('Chicken caesar wrap and an apple', [13, 0], [590, 38, 52, 24], ['chicken', 'tortilla', 'romaine', 'apple'], ['high protein'], 87),
  meal('Lentil soup with a side salad', [12, 15], [430, 21, 58, 11], ['lentils', 'carrots', 'mixed greens'], ['fiber', 'plant-based'], 85),
  meal('Leftover pasta with pesto', [13, 20], [640, 18, 82, 26], ['pasta', 'pesto', 'parmesan'], ['refined carbs'], 88),
];

const dinners = [
  meal('Spicy ramen with egg, chili oil and scallions', [20, 10], [780, 25, 92, 32], ['noodles', 'pork broth', 'egg', 'chili oil'], ['high sodium', 'spicy', 'late meal'], 88),
  meal('Grilled chicken, roasted sweet potato and broccoli', [19, 0], [560, 45, 48, 16], ['chicken', 'sweet potato', 'broccoli'], ['high protein', 'balanced'], 92),
  meal('Pepperoni pizza, two slices, and a soda', [20, 30], [820, 30, 96, 34], ['pizza', 'pepperoni', 'soda'], ['refined carbs', 'added sugar', 'late meal'], 90),
  meal('Tofu stir-fry with peppers and brown rice', [18, 45], [540, 26, 64, 18], ['tofu', 'bell peppers', 'brown rice'], ['plant-based', 'balanced'], 86),
];

const snacks = [
  meal('Handful of almonds', [15, 30], [170, 6, 6, 15], ['almonds'], ['snack'], 95),
  meal('Iced oat latte', [14, 0], [180, 3, 26, 7], ['oat milk', 'espresso'], ['snack', 'caffeine'], 90),
];

const SEED_DAYS = 14;

function plannedMeals(daysAgo: number): MealTemplate[] {
  const day = [
    breakfasts[(daysAgo * 2) % breakfasts.length],
    lunches[(daysAgo + 1) % lunches.length],
    dinners[(daysAgo * 3) % dinners.length],
  ];
  if (daysAgo % 3 === 1) day.splice(2, 0, snacks[daysAgo % snacks.length]);
  return day;
}

export function seedEntries(now = new Date()): JournalEntry[] {
  const entries: JournalEntry[] = [];
  for (let d = 0; d < SEED_DAYS; d++) {
    plannedMeals(d).forEach((m, slot) => {
      const eatenAt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - d, m.at[0], m.at[1]);
      if (eatenAt > now) return;
      entries.push({
        id: `seed-${d}-${slot}`,
        text: m.text,
        eatenAt: eatenAt.toISOString(),
        attachments: [],
        status: 'complete',
        analysis: m.analysis,
      });
    });
  }
  return entries;
}

const clamp = (n: number) => Math.max(1, Math.min(5, n));

/** Daily check-ins for completed days (today's check-in hasn't happened yet). */
export function seedCheckIns(now = new Date()): CheckIn[] {
  const checkIns: CheckIn[] = [];
  for (let d = 1; d < SEED_DAYS; d++) {
    const meals = plannedMeals(d);
    const tags = new Set(meals.flatMap((m) => m.analysis.tags));
    const sleep = clamp(tags.has('late meal') ? 2 + (d % 2) : 4 + (d % 3 === 0 ? 1 : 0));
    const energy = clamp(2 + (tags.has('high protein') ? 1 : 0) + (sleep >= 4 ? 1 : 0) + (d % 4 === 0 ? 1 : 0));
    const skin = clamp(4 + (d % 5 === 0 ? 1 : 0) - (tags.has('added sugar') || tags.has('high sodium') ? 1 : 0));
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - d);
    checkIns.push({ day: dayKey(date), skin, sleep, energy });
  }
  return checkIns;
}

export const goals: Goal[] = [
  {
    id: 'goal-skin',
    title: 'Clear skin',
    description: 'Skin rated 4 or higher',
    metric: 'skin',
    target: 4,
    days: 14,
  },
  {
    id: 'goal-sleep',
    title: 'Restful sleep',
    description: 'Sleep rated 4 or higher',
    metric: 'sleep',
    target: 4,
    days: 7,
  },
  {
    id: 'goal-energy',
    title: 'Steady energy',
    description: 'Energy rated 4 or higher',
    metric: 'energy',
    target: 4,
    days: 10,
  },
];
