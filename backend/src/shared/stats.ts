import type { CheckIn, FoodEntry, Goal } from './schema';
import { addDays, datesBetween } from './time';

// Deterministic analytics, ported from app/(main)/analytics/page.tsx.
// The LLM never computes numbers: get_stats returns these and the model only
// phrases them. Results are observations about the user's own logs.

type Metric = 'skin' | 'sleep' | 'energy';
const METRICS: Metric[] = ['skin', 'sleep', 'energy'];

/** Minimal entry fields the stats need, so seed data and saved entries both fit. */
export type StatsEntry = Pick<FoodEntry, 'localDate' | 'localTime' | 'tags' | 'nutrition'>;

export const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round1 = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

export type Observation = {
  tag: string;
  metric: Metric;
  withTag: number;
  without: number;
  diff: number;
  /** Number of check-in days that had the tag. */
  n: number;
};

/** Compare a check-in metric on days with vs without a tag. Needs 2+ days on each side. */
export function observation(entries: StatsEntry[], checkIns: CheckIn[], tag: string, metric: Metric): Observation | null {
  const taggedDays = new Set(entries.filter((e) => e.tags.includes(tag)).map((e) => e.localDate));
  const withTag = checkIns.filter((c) => taggedDays.has(c.date)).map((c) => c[metric]);
  const without = checkIns.filter((c) => !taggedDays.has(c.date)).map((c) => c[metric]);
  if (withTag.length < 2 || without.length < 2) return null;
  const a = average(withTag)!;
  const b = average(without)!;
  return { tag, metric, withTag: round1(a)!, without: round1(b)!, diff: round1(a - b)!, n: withTag.length };
}

export type GoalProgress = {
  id: string;
  title: string;
  metric: Metric;
  target: number;
  windowDays: number;
  /** Days in the goal's window (ending `to`) with a check-in at or above target. */
  daysMet: number;
  daysCheckedIn: number;
};

export function goalProgress(goal: Goal, checkIns: CheckIn[], to: string): GoalProgress {
  const window = new Set(datesBetween(addDays(to, -(goal.days - 1)), to));
  const inWindow = checkIns.filter((c) => window.has(c.date));
  return {
    id: goal.id,
    title: goal.title,
    metric: goal.metric,
    target: goal.target,
    windowDays: goal.days,
    daysMet: inWindow.filter((c) => c[goal.metric] >= goal.target).length,
    daysCheckedIn: inWindow.length,
  };
}

export type Summary = {
  from: string;
  to: string;
  days: number;
  meals: number;
  daysLogged: number;
  topTags: { tag: string; count: number; days: number }[];
  avgCaloriesPerLoggedDay: number | null;
  avgProteinPerMeal: number | null;
  checkInAverages: Record<Metric, number | null>;
  goals: GoalProgress[];
  observations: Observation[];
};

/** Everything get_stats and the analytics page need for a date range (inclusive). */
export function summarize(entries: StatsEntry[], checkIns: CheckIn[], goals: Goal[], from: string, to: string): Summary {
  const inRange = entries.filter((e) => e.localDate >= from && e.localDate <= to);
  const checks = checkIns.filter((c) => c.date >= from && c.date <= to);
  const dates = new Set(inRange.map((e) => e.localDate));

  const tagStats = new Map<string, { count: number; days: Set<string> }>();
  for (const e of inRange) {
    for (const t of e.tags) {
      const s = tagStats.get(t) ?? { count: 0, days: new Set<string>() };
      s.count += 1;
      s.days.add(e.localDate);
      tagStats.set(t, s);
    }
  }
  const topTags = [...tagStats.entries()]
    .map(([tag, s]) => ({ tag, count: s.count, days: s.days.size }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const withNutrition = inRange.filter((e) => e.nutrition);
  const caloriesByDay = new Map<string, number>();
  for (const e of withNutrition) {
    caloriesByDay.set(e.localDate, (caloriesByDay.get(e.localDate) ?? 0) + e.nutrition!.calories);
  }

  const observations = topTags
    .flatMap(({ tag }) => METRICS.map((m) => observation(inRange, checks, tag, m)))
    .filter((o): o is Observation => o !== null && Math.abs(o.diff) >= 0.3)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, 5);

  return {
    from,
    to,
    days: datesBetween(from, to).length,
    meals: inRange.length,
    daysLogged: dates.size,
    topTags,
    avgCaloriesPerLoggedDay: round1(average([...caloriesByDay.values()])),
    avgProteinPerMeal: round1(average(withNutrition.map((e) => e.nutrition!.protein))),
    checkInAverages: Object.fromEntries(
      METRICS.map((m) => [m, round1(average(checks.map((c) => c[m])))]),
    ) as Record<Metric, number | null>,
    goals: goals.map((g) => goalProgress(g, checkIns, to)),
    observations,
  };
}
