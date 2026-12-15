import type { Summary } from '../shared/stats';
import type { SummaryPeriod } from '../shared/schema';

// The model's only job here is wording. Every number comes from summarize(),
// so a summary can't contain a statistic the code didn't compute.

export const SUMMARY_SYSTEM_PROMPT = `You write short check-in summaries for BiteLog, a personal food journal.
You receive statistics computed from the user's own logs as JSON.

Rules:
- Use only facts and numbers that are in the JSON. Never invent foods, dates or numbers.
- Mention progress on each goal, using daysMet and windowDays.
- Describe patterns as observations from their logs ("on days with X, your sleep averaged Y"), never as causes.
- Do not give medical, diagnostic or treatment advice, and don't tell the user what to eat.
- If little was logged, say so plainly and kindly.
- Write 2 to 4 sentences, under 80 words, plain text, addressed to the user as "you".`;

/** What the model and the template both work from. Calories are left out on purpose: users can hide nutrition numbers. */
export type SummaryInput = Pick<Summary, 'from' | 'to' | 'days' | 'meals' | 'daysLogged' | 'topTags' | 'checkInAverages' | 'goals' | 'observations'> & {
  period: SummaryPeriod;
};

export function summaryInput(period: SummaryPeriod, stats: Summary): SummaryInput {
  const { from, to, days, meals, daysLogged, topTags, checkInAverages, goals, observations } = stats;
  return { period, from, to, days, meals, daysLogged, topTags: topTags.slice(0, 5), checkInAverages, goals, observations: observations.slice(0, 2) };
}

/** Marker the mock model looks for; the JSON follows it. */
export const STATS_MARKER = 'STATS_JSON:';

export function summaryRequest(input: SummaryInput) {
  const when = input.period === 'daily' ? `the day ${input.to}` : `the week ${input.from} to ${input.to}`;
  return `Write the ${input.period} summary for ${when}.\n${STATS_MARKER}\n${JSON.stringify(input)}`;
}
