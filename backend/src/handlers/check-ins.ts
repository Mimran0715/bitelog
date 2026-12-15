import { handle, HttpError, json, parseBody, userIdFrom, type Event } from '../lib/http';
import { getRepo } from '../lib/repo';
import { CheckIn } from '../shared/schema';
import { dateRange } from './common';

// GET  /check-ins?from=&to=
// POST /check-ins   { date, skin, sleep, energy }  (one per day; posting again replaces it)

export const handler = handle(async (event: Event) => {
  const userId = userIdFrom(event);
  const repo = getRepo();

  switch (event.routeKey) {
    case 'GET /check-ins': {
      const { from, to } = dateRange(event);
      return json(200, { checkIns: await repo.listCheckIns(userId, from, to) });
    }
    case 'POST /check-ins': {
      const checkIn = parseBody(event, CheckIn);
      await repo.putCheckIn(userId, checkIn);
      return json(200, { checkIn });
    }
    default:
      throw new HttpError(404, 'Not found');
  }
});
