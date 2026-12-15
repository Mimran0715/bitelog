import { config } from '../config';
import type { Repo } from '../lib/repo';
import type { ModelClient } from '../model/types';
import type { PeriodSummary, SummaryPeriod } from '../shared/schema';
import { summarize } from '../shared/stats';
import { addDays, isValidTimeZone, toLocal } from '../shared/time';
import { SUMMARY_SYSTEM_PROMPT, summaryInput, summaryRequest } from './prompt';
import { templateSummary } from './template';

// Writes one user's daily or weekly summary:
//   1. work out the user's timezone and the period that just ended there
//   2. load entries, check-ins and goals, and compute the stats in code
//   3. ask the model to phrase the stats (or fall back to a template)
//   4. save it under SUMMARY#<period>#<last day>

const MAX_TEXT = 1200;
/** Goals can look back up to 90 days. */
const GOAL_LOOKBACK_DAYS = 90;

export type SummarizeUserInput = {
  userId: string;
  period: SummaryPeriod;
  now: Date;
  repo: Repo;
  model: ModelClient;
  /** Model-call counter to charge (same daily caps as the chat). */
  usageKey: string;
  dailyModelCalls: number;
};

export type SummarizeResult = { status: 'written'; summary: PeriodSummary } | { status: 'skipped'; reason: string };

export async function summarizeUser(input: SummarizeUserInput): Promise<SummarizeResult> {
  const { userId, period, now, repo, model } = input;

  // The user's timezone is the one on their latest entry (the browser sends it
  // with every meal), so "yesterday" means their yesterday.
  const utcToday = now.toISOString().slice(0, 10);
  const recent = await repo.listEntries(userId, addDays(utcToday, -31), addDays(utcToday, 1));
  const latest = [...recent].sort((a, b) => b.eatenAt.localeCompare(a.eatenAt))[0];
  const timezone = latest && isValidTimeZone(latest.timezone) ? latest.timezone : config.summaries.defaultTimezone;

  const to = addDays(toLocal(now, timezone).date, -1);
  const from = period === 'daily' ? to : addDays(to, -6);

  const entries = recent.filter((e) => e.localDate >= from && e.localDate <= to);
  const checkIns = await repo.listCheckIns(userId, addDays(to, -(GOAL_LOOKBACK_DAYS - 1)), to);
  const checkInsInPeriod = checkIns.filter((c) => c.date >= from && c.date <= to);
  if (entries.length === 0 && checkInsInPeriod.length === 0) {
    return { status: 'skipped', reason: 'nothing logged in the period' };
  }

  const goals = await repo.listGoals(userId);
  const stats = summarize(entries, checkIns, goals, from, to);
  const promptInput = summaryInput(period, stats);

  let text = templateSummary(promptInput);
  let source: PeriodSummary['source'] = 'template';
  let modelId = 'template';
  if (await repo.takeModelCall(input.usageKey, input.dailyModelCalls)) {
    try {
      const out = await model.converse({
        system: SUMMARY_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: [{ text: summaryRequest(promptInput) }] }],
        tools: [],
        maxTokens: config.summaries.maxTokens,
      });
      const written = out.message.content
        .map((b) => ('text' in b ? b.text : ''))
        .join('')
        .trim();
      // Keep the model's text only if it looks like a summary; otherwise use the template.
      if (written.length >= 20) {
        text = written.slice(0, MAX_TEXT);
        source = 'model';
        modelId = model.modelId;
      }
    } catch (err) {
      console.warn(JSON.stringify({ msg: 'summary model call failed, using template', userId, error: (err as Error).name }));
    }
  }

  const summary: PeriodSummary = {
    period,
    from,
    to,
    timezone,
    text,
    source,
    modelId,
    stats: {
      meals: stats.meals,
      daysLogged: stats.daysLogged,
      days: stats.days,
      topTags: stats.topTags.slice(0, 5),
      goals: stats.goals,
    },
    createdAt: now.toISOString(),
  };
  await repo.putSummary(userId, summary);
  return { status: 'written', summary };
}
