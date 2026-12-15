import { z } from 'zod';
import { config } from '../config';
import { handle, HttpError, json, parseBody, userIdFrom, type Event } from '../lib/http';
import { getPhotoStore, newPhotoKey } from '../lib/photos';

// POST /food-entries/photo-upload-url (Cognito JWT required)
// The browser resizes the photo to a JPEG (max ~1024px), then asks for a URL to
// PUT it to. The URL is signed for this user's prefix, JPEG only, the exact
// declared size, and 5 minutes. The chat Lambda checks the size again on read.

const UploadRequest = z.object({
  contentType: z.literal('image/jpeg'),
  size: z.number().int().positive(),
});

export const handler = handle(async (event: Event) => {
  const userId = userIdFrom(event);
  const { size } = parseBody(event, UploadRequest);
  if (size > config.maxUploadBytes) {
    throw new HttpError(413, `Photo must be under ${Math.floor(config.maxUploadBytes / 1000)} KB after resizing`);
  }
  const key = newPhotoKey(userId);
  const uploadUrl = await getPhotoStore().uploadUrl(key, size);
  return json(200, { uploadUrl, key, expiresIn: 300, headers: { 'content-type': 'image/jpeg' } });
});
