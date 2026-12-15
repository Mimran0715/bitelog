import { runChat } from '../chat/run';
import { config } from '../config';
import { handle, HttpError, json, parseBody, userIdFrom, type Event } from '../lib/http';
import { getPhotoStore, ownsPhoto, PhotoTooLargeError } from '../lib/photos';
import { getRepo } from '../lib/repo';
import { getModel } from '../model';
import { ChatRequest } from '../shared/schema';
import { isValidTimeZone } from '../shared/time';

// POST /chat (Cognito JWT required)
// One endpoint for everything typed in the chat box: the model decides whether
// to log a meal (returns a draft) or answer a question from the user's data.

export const handler = handle(async (event: Event) => {
  const userId = userIdFrom(event);
  const request = parseBody(event, ChatRequest);
  if (!isValidTimeZone(request.timezone)) throw new HttpError(400, 'Unknown timezone');

  let photo: { key: string; bytes: Uint8Array } | undefined;
  if (request.photoKey) {
    // Only the caller's own uploads can be read, whatever key the browser sends.
    if (!ownsPhoto(userId, request.photoKey)) throw new HttpError(403, 'Not your photo');
    try {
      photo = { key: request.photoKey, bytes: await getPhotoStore().read(request.photoKey) };
    } catch (err) {
      if (err instanceof PhotoTooLargeError) throw new HttpError(413, 'Photo is too large');
      throw new HttpError(400, 'Photo not found. Upload it first.');
    }
  }

  const response = await runChat({
    userId,
    repo: getRepo(),
    model: getModel(),
    request,
    photo,
    limits: config.user,
    usageKey: `user#${userId}`,
  });
  return json(200, response);
});
