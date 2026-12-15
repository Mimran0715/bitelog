import { randomBytes } from 'node:crypto';
import { handle, HttpError, json, noContent, parseBody, userIdFrom, type Event } from '../lib/http';
import { getPhotoStore, ownsPhoto } from '../lib/photos';
import { getRepo } from '../lib/repo';
import { Draft, type FoodEntry } from '../shared/schema';
import { LATE_MEAL_FROM } from '../shared/tags';
import { compactUtc, fromLocal, isValidTimeZone } from '../shared/time';
import { dateRange, pathParam } from './common';

// GET    /food-entries?from=&to=   list entries by local date (photo URLs included)
// POST   /food-entries             save a confirmed (possibly edited) draft
// DELETE /food-entries/{id}

export const handler = handle(async (event: Event) => {
  const userId = userIdFrom(event);
  const repo = getRepo();

  switch (event.routeKey) {
    case 'GET /food-entries': {
      const { from, to } = dateRange(event);
      const entries = await repo.listEntries(userId, from, to);
      return json(200, { entries: await withPhotoUrls(entries) });
    }

    case 'POST /food-entries': {
      const draft = parseBody(event, Draft);
      if (!isValidTimeZone(draft.timezone)) throw new HttpError(400, 'Unknown timezone');
      if (draft.photoKey && !ownsPhoto(userId, draft.photoKey)) throw new HttpError(403, 'Not your photo');
      const entry = toEntry(draft);
      await repo.putEntry(userId, entry);
      return json(201, { entry });
    }

    case 'DELETE /food-entries/{id}': {
      const deleted = await repo.deleteEntry(userId, pathParam(event, 'id'));
      return deleted ? noContent() : json(404, { error: 'Entry not found' });
    }

    default:
      throw new HttpError(404, 'Not found');
  }
});

/** Turn a confirmed draft into a stored entry with a UTC timestamp and a time-sortable id. */
export function toEntry(draft: Draft, now = new Date()): FoodEntry {
  // No time given: assume midday, so the entry still lands on the right local day.
  const eatenAt = fromLocal(draft.localDate, draft.localTime ?? '12:00', draft.timezone);
  // "late meal" is derived from the time, so recompute it after any edits.
  const tags = draft.tags.filter((t) => t !== 'late meal');
  if (draft.localTime && draft.localTime >= LATE_MEAL_FROM) tags.push('late meal');
  return {
    ...draft,
    tags,
    id: `${compactUtc(eatenAt)}-${randomBytes(4).toString('hex')}`,
    eatenAt: eatenAt.toISOString(),
    createdAt: now.toISOString(),
  };
}

export async function withPhotoUrls(entries: FoodEntry[]) {
  const photos = getPhotoStore();
  return Promise.all(entries.map(async (e) => (e.photoKey ? { ...e, photoUrl: await photos.viewUrl(e.photoKey) } : e)));
}
