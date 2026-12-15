import { createHash } from 'node:crypto';
import { runChat } from '../chat/run';
import { config, DEMO_USER_ID } from '../config';
import { handle, HttpError, json, parseBody, type Event } from '../lib/http';
import { getRepo, type Repo } from '../lib/repo';
import { getModel } from '../model';
import { DEMO_PHOTO_MAX_BYTES, DemoChatRequest } from '../shared/schema';
import { isValidTimeZone } from '../shared/time';

// POST /demo/chat (public, no login)
// Same chat loop as /chat, pointed at the read-only sample data, with tighter
// limits: a global daily cap shared by all visitors, fewer output tokens and
// shorter history. API Gateway also throttles this route separately. Tools
// only read, and log_entry returns a draft that the browser keeps for that
// session only, so visitors can't change shared data.
//
// Photos: guests can't get S3 upload URLs, so a demo photo comes inline as a
// base64 JPEG, goes to the model and is never stored. Each IP gets one photo
// a UTC day, and all visitors share a daily photo cap.
// Its IAM role can only read the demo partition and update the demo counters.

export const PHOTO_USED_REPLY = "You've used today's demo photo. The full app analyzes a photo with every meal.";
export const PHOTOS_GONE_REPLY = "The demo has used all of today's photos. Try again tomorrow, or describe your meal in words.";

export const handler = handle(async (event: Event) => {
  const request = parseBody(event, DemoChatRequest);
  if (request.photoKey) throw new HttpError(400, 'Demo photos are sent inline, not uploaded');
  if (!isValidTimeZone(request.timezone)) throw new HttpError(400, 'Unknown timezone');

  const repo = getRepo();
  let photo: { bytes: Uint8Array } | undefined;
  if (request.photo) {
    const bytes = decodeJpeg(request.photo); // check the image before spending any allowance on it
    await takeDemoPhoto(repo, event);
    photo = { bytes };
  }

  const response = await runChat({
    userId: DEMO_USER_ID,
    repo,
    model: getModel(),
    request,
    photo,
    limits: config.demo,
    usageKey: 'demo',
  });
  return json(200, response);
});

function decodeJpeg(base64: string): Uint8Array {
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.byteLength > DEMO_PHOTO_MAX_BYTES) throw new HttpError(413, 'Photo is too large');
  // JPEG files start with FF D8 FF; anything else is refused before it reaches the model.
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new HttpError(400, 'Photo must be a JPEG');
  return new Uint8Array(bytes);
}

/**
 * Per-IP allowance first, then the global cap. The counter key holds a hash of
 * the IP and the date, never the address itself, and expires with the day's
 * other usage counters (DynamoDB TTL).
 */
async function takeDemoPhoto(repo: Repo, event: Event) {
  const ip = event.requestContext?.http?.sourceIp ?? 'unknown';
  const day = new Date().toISOString().slice(0, 10);
  const visitor = createHash('sha256').update(`${ip}|${day}`).digest('hex').slice(0, 32);
  if (!(await repo.takeModelCall(`demo-photo#${visitor}`, config.demo.photosPerIp))) {
    throw new HttpError(429, PHOTO_USED_REPLY);
  }
  if (!(await repo.takeModelCall('demo-photo', config.demo.dailyPhotos))) {
    throw new HttpError(429, PHOTOS_GONE_REPLY);
  }
}
