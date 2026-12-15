import type { CheckIn, FoodEntry, Goal, Nutrition } from './shared/schema';
import { LATE_MEAL_FROM } from './shared/tags';
import { addDays, compactUtc, fromLocal, toLocal } from './shared/time';
import type { z } from 'zod';

// Sample data for the demo user (and optionally your own account), generated
// relative to "today" so the journal always shows recent days. Same meals as
// the prototype's app/_lib/mock-data.ts, in the API's data shape, with a few
// afternoon coffees so "caffeine after 3pm" has something to find.

type Meal = {
  text: string;
  time: string;
  mealType: FoodEntry['mealType'];
  items: string[];
  tags: string[];
  nutrition: z.infer<typeof Nutrition>;
};

const m = (
  mealType: Meal['mealType'],
  text: string,
  time: string,
  [calories, protein, carbs, fat]: number[],
  items: string[],
  tags: string[],
): Meal => ({ mealType, text, time, items, tags, nutrition: { calories, protein, carbs, fat } });

const breakfasts = [
  m('breakfast', 'Greek yogurt with blueberries, granola and a drizzle of honey', '08:30', [410, 27, 46, 13], ['greek yogurt', 'blueberries', 'granola', 'honey'], ['dairy', 'gluten', 'fiber', 'added sugar']),
  m('breakfast', 'Oatmeal with banana and peanut butter', '08:00', [450, 15, 62, 16], ['oats', 'banana', 'peanut butter'], ['fiber']),
  m('breakfast', 'Two scrambled eggs on sourdough toast, black coffee', '09:00', [420, 22, 34, 20], ['eggs', 'sourdough', 'coffee'], ['gluten', 'high protein', 'caffeine']),
];
const lunches = [
  m('lunch', 'Salmon rice bowl with avocado, cucumber and sesame dressing', '12:35', [620, 42, 58, 24], ['salmon', 'brown rice', 'avocado', 'cucumber'], ['high protein', 'fiber']),
  m('lunch', 'Chicken caesar wrap and an apple', '13:00', [590, 38, 52, 24], ['chicken', 'tortilla', 'romaine', 'parmesan', 'apple'], ['high protein', 'gluten', 'dairy']),
  m('lunch', 'Lentil soup with a side salad', '12:15', [430, 21, 58, 11], ['lentils', 'carrots', 'mixed greens'], ['fiber', 'plant-based']),
  m('lunch', 'Leftover pasta with pesto', '13:20', [640, 18, 82, 26], ['pasta', 'pesto', 'parmesan'], ['gluten', 'dairy', 'refined carbs']),
];
const dinners = [
  m('dinner', 'Spicy ramen with egg, chili oil and scallions', '20:10', [780, 25, 92, 32], ['ramen noodles', 'pork broth', 'egg', 'chili oil'], ['gluten', 'high sodium', 'spicy']),
  m('dinner', 'Grilled chicken, roasted sweet potato and broccoli', '19:00', [560, 45, 48, 16], ['chicken', 'sweet potato', 'broccoli'], ['high protein', 'fiber']),
  m('dinner', 'Pepperoni pizza, two slices, and a soda', '20:30', [820, 30, 96, 34], ['pizza', 'pepperoni', 'soda'], ['gluten', 'dairy', 'refined carbs', 'added sugar', 'caffeine']),
  m('dinner', 'Tofu stir-fry with peppers and brown rice', '18:45', [540, 26, 64, 18], ['tofu', 'bell peppers', 'brown rice'], ['plant-based', 'high protein']),
];
const snacks = [
  m('snack', 'Handful of almonds', '15:30', [170, 6, 6, 15], ['almonds'], []),
  m('drink', 'Iced oat latte', '15:45', [180, 3, 26, 7], ['oat milk', 'espresso'], ['caffeine']),
  m('drink', 'Cold brew, black', '16:10', [5, 0, 1, 0], ['cold brew coffee'], ['caffeine']),
];

export const SEED_DAYS = 21;

function plannedMeals(daysAgo: number): Meal[] {
  const day = [
    breakfasts[(daysAgo * 2) % breakfasts.length],
    lunches[(daysAgo + 1) % lunches.length],
    dinners[(daysAgo * 3) % dinners.length],
  ];
  if (daysAgo % 3 !== 0) day.splice(2, 0, snacks[daysAgo % snacks.length]);
  return day;
}

const clamp = (n: number) => Math.max(1, Math.min(5, n));

export function seedData(timezone: string, now = new Date()) {
  const { date: today, time: nowTime } = toLocal(now, timezone);
  const entries: FoodEntry[] = [];
  const checkIns: CheckIn[] = [];

  for (let d = 0; d < SEED_DAYS; d++) {
    const date = addDays(today, -d);
    const meals = plannedMeals(d).filter((meal) => d > 0 || meal.time <= nowTime);

    meals.forEach((meal, i) => {
      const eatenAt = fromLocal(date, meal.time, timezone);
      const tags = meal.time >= LATE_MEAL_FROM ? [...meal.tags, 'late meal'] : meal.tags;
      entries.push({
        id: `${compactUtc(eatenAt)}-seed${String(d).padStart(2, '0')}${i}`,
        text: meal.text,
        items: meal.items.map((name) => ({ name })),
        mealType: meal.mealType,
        localDate: date,
        localTime: meal.time,
        timezone,
        tags,
        symptoms: [],
        notes: null,
        nutrition: meal.nutrition,
        confidence: { items: 0.9, mealType: 0.95, time: 0.9, tags: 0.85, nutrition: 0.6 },
        needsReview: false,
        modelId: 'seed',
        eatenAt: eatenAt.toISOString(),
        createdAt: eatenAt.toISOString(),
      });
    });

    // Today's check-in hasn't happened yet.
    if (d === 0) continue;
    const tags = new Set(plannedMeals(d).flatMap((meal) => [...meal.tags, ...(meal.time >= LATE_MEAL_FROM ? ['late meal'] : [])]));
    const sleep = clamp(tags.has('late meal') ? 2 + (d % 2) : 4 + (d % 3 === 0 ? 1 : 0));
    const energy = clamp(2 + (tags.has('high protein') ? 1 : 0) + (sleep >= 4 ? 1 : 0) + (d % 4 === 0 ? 1 : 0));
    const skin = clamp(4 + (d % 5 === 0 ? 1 : 0) - (tags.has('added sugar') || tags.has('high sodium') ? 1 : 0));
    checkIns.push({ date, skin, sleep, energy });
  }

  const goals: Goal[] = [
    { id: 'goal-skin', title: 'Clear skin', description: 'Skin rated 4 or higher', metric: 'skin', target: 4, days: 14 },
    { id: 'goal-sleep', title: 'Restful sleep', description: 'Sleep rated 4 or higher', metric: 'sleep', target: 4, days: 7 },
    { id: 'goal-energy', title: 'Steady energy', description: 'Energy rated 4 or higher', metric: 'energy', target: 4, days: 10 },
  ];

  return { entries, checkIns, goals };
}
