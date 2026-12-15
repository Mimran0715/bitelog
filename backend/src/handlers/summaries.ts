import { handle, HttpError, json, userIdFrom, type Event } from '../lib/http';
import { getRepo } from '../lib/repo';
import { latestSummaries } from './common';

// GET /summaries (Cognito JWT required)
// The newest daily and weekly summaries written by the scheduled job. Read-only:
// this function's role can Query the table and nothing else.

export const handler = handle(async (event: Event) => {
  if (event.routeKey !== 'GET /summaries') throw new HttpError(404, 'Not found');
  return json(200, await latestSummaries(getRepo(), userIdFrom(event)));
});
