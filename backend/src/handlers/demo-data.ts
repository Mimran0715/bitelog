import { DEMO_USER_ID } from '../config';
import { handle, HttpError, json, type Event } from '../lib/http';
import { getRepo } from '../lib/repo';
import { dateRange, latestSummaries } from './common';

// GET /demo/food-entries, /demo/check-ins, /demo/goals, /demo/summaries (public, read-only)
// The sample journal shown to visitors who aren't logged in. This function's
// IAM role can only Query the USER#demo partition, so it cannot read or write
// any real user's data even if this code had a bug.

export const handler = handle(async (event: Event) => {
  const repo = getRepo();
  switch (event.routeKey) {
    case 'GET /demo/food-entries': {
      const { from, to } = dateRange(event);
      return json(200, { entries: await repo.listEntries(DEMO_USER_ID, from, to) });
    }
    case 'GET /demo/check-ins': {
      const { from, to } = dateRange(event);
      return json(200, { checkIns: await repo.listCheckIns(DEMO_USER_ID, from, to) });
    }
    case 'GET /demo/goals':
      return json(200, { goals: await repo.listGoals(DEMO_USER_ID) });
    case 'GET /demo/summaries':
      return json(200, await latestSummaries(repo, DEMO_USER_ID));
    default:
      throw new HttpError(404, 'Not found');
  }
});
