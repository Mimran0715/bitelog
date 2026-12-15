import type { Repo } from '../lib/repo';
import { HttpError, type Event } from '../lib/http';
import { LocalDate } from '../shared/schema';
import { addDays, datesBetween } from '../shared/time';

const MAX_LIST_DAYS = 92;

/** `?from=YYYY-MM-DD&to=YYYY-MM-DD`, defaulting to the last 30 days (UTC). */
export function dateRange(event: Event) {
  const q = event.queryStringParameters ?? {};
  const to = q.to ?? new Date().toISOString().slice(0, 10);
  const from = q.from ?? addDays(to, -29);
  if (!LocalDate.safeParse(from).success || !LocalDate.safeParse(to).success) {
    throw new HttpError(400, 'from and to must be YYYY-MM-DD');
  }
  if (from > to) throw new HttpError(400, 'from must be on or before to');
  if (datesBetween(from, to).length > MAX_LIST_DAYS) throw new HttpError(400, `Range is limited to ${MAX_LIST_DAYS} days`);
  return { from, to };
}

export function pathParam(event: Event, name: string) {
  const value = event.pathParameters?.[name];
  if (!value || value.length > 100) throw new HttpError(400, `Missing ${name}`);
  return value;
}

/** Response of GET /summaries and GET /demo/summaries: newest first. */
export async function latestSummaries(repo: Repo, userId: string) {
  const [daily, weekly] = await Promise.all([repo.listSummaries(userId, 'daily', 7), repo.listSummaries(userId, 'weekly', 4)]);
  return { daily, weekly };
}
