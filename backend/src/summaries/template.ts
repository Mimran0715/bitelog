import type { SummaryInput } from './prompt';

// Plain-text summary built from the numbers alone. Used by the mock model,
// and as the fallback when the real model is unavailable or over its cap, so
// a scheduled run always produces something.

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function templateSummary(input: SummaryInput): string {
  const parts: string[] = [];
  if (input.period === 'daily') {
    parts.push(input.meals ? `On ${input.to} you logged ${plural(input.meals, 'meal')}.` : `You didn't log any meals on ${input.to}.`);
  } else {
    parts.push(
      input.meals
        ? `From ${input.from} to ${input.to} you logged ${plural(input.meals, 'meal')} on ${input.daysLogged} of ${input.days} days.`
        : `You didn't log any meals from ${input.from} to ${input.to}.`,
    );
  }
  if (input.topTags.length) {
    parts.push(`Most common tags: ${input.topTags.slice(0, 3).map((t) => `${t.tag} (${t.count})`).join(', ')}.`);
  }
  for (const g of input.goals) {
    parts.push(
      g.daysCheckedIn
        ? `${g.title}: target met on ${g.daysMet} of the last ${g.windowDays} days.`
        : `${g.title}: no check-ins in the last ${g.windowDays} days yet.`,
    );
  }
  const o = input.observations[0];
  if (input.period === 'weekly' && o) {
    parts.push(`On days with ${o.tag}, your ${o.metric} averaged ${o.withTag} vs ${o.without} on other days (an observation, not a cause).`);
  }
  return parts.join(' ');
}
