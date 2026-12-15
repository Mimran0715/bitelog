import { config, DEMO_USER_ID } from '../config';
import { getRepo } from '../lib/repo';
import { listUserIds } from '../lib/users';
import { getModel } from '../model';
import { SummaryPeriod } from '../shared/schema';
import { summarizeUser } from '../summaries/run';

// Scheduled job, not an API route. EventBridge Scheduler invokes it with
//   {"period": "daily"}   every morning
//   {"period": "weekly"}  every Monday morning
// For each user (from Cognito) plus the public demo, it writes a summary of
// the period that just ended. One user's failure doesn't stop the others.
//
// Run it by hand:  sam remote invoke SummariesJobFunction --event '{"period":"daily"}' ...

type ScheduledEvent = { period?: string };

export async function handler(event: ScheduledEvent) {
  const parsed = SummaryPeriod.safeParse(event?.period);
  if (!parsed.success) throw new Error(`period must be "daily" or "weekly", got ${JSON.stringify(event?.period)}`);
  const period = parsed.data;

  const now = new Date();
  const users = [...(await listUserIds()), DEMO_USER_ID];
  const result = { period, users: users.length, written: 0, skipped: 0, failed: 0 };

  // One at a time: a handful of users, and it keeps Gemini's free tier well under its per-minute limit.
  for (const userId of users) {
    const demo = userId === DEMO_USER_ID;
    try {
      const outcome = await summarizeUser({
        userId,
        period,
        now,
        repo: getRepo(),
        model: getModel(),
        usageKey: demo ? 'demo' : `user#${userId}`,
        dailyModelCalls: demo ? config.demo.dailyModelCalls : config.user.dailyModelCalls,
      });
      result[outcome.status] += 1;
    } catch (err) {
      result.failed += 1;
      console.error(JSON.stringify({ msg: 'summary failed', userId, error: (err as Error).message }));
    }
  }

  console.log(JSON.stringify({ msg: 'summaries done', ...result }));
  return result;
}
