import { randomBytes } from 'node:crypto';
import { handle, HttpError, json, noContent, parseBody, userIdFrom, type Event } from '../lib/http';
import { getRepo } from '../lib/repo';
import { GoalInput } from '../shared/schema';
import { pathParam } from './common';

// GET    /goals
// POST   /goals        create
// PUT    /goals/{id}   replace
// DELETE /goals/{id}

export const handler = handle(async (event: Event) => {
  const userId = userIdFrom(event);
  const repo = getRepo();

  switch (event.routeKey) {
    case 'GET /goals':
      return json(200, { goals: await repo.listGoals(userId) });

    case 'POST /goals': {
      const goal = { ...parseBody(event, GoalInput), id: `goal-${randomBytes(4).toString('hex')}` };
      await repo.putGoal(userId, goal);
      return json(201, { goal });
    }

    case 'PUT /goals/{id}': {
      const id = pathParam(event, 'id');
      const existing = await repo.listGoals(userId);
      if (!existing.some((g) => g.id === id)) throw new HttpError(404, 'Goal not found');
      const goal = { ...parseBody(event, GoalInput), id };
      await repo.putGoal(userId, goal);
      return json(200, { goal });
    }

    case 'DELETE /goals/{id}': {
      const deleted = await repo.deleteGoal(userId, pathParam(event, 'id'));
      return deleted ? noContent() : json(404, { error: 'Goal not found' });
    }

    default:
      throw new HttpError(404, 'Not found');
  }
});
