import { runChat } from '../chat/run';
import { config, DEMO_USER_ID } from '../config';
import { handle, HttpError, json, parseBody, type Event } from '../lib/http';
import { getRepo } from '../lib/repo';
import { getModel } from '../model';
import { ChatRequest } from '../shared/schema';
import { isValidTimeZone } from '../shared/time';

// POST /demo/chat (public, no login)
// Same chat loop as /chat, pointed at the read-only sample data, with tighter
// limits: a global daily cap shared by all visitors, fewer output tokens,
// shorter history and no photos. API Gateway also throttles this route
// separately. Tools only read, and log_entry returns a draft that the
// browser keeps for that session only, so visitors can't change shared data.
// Its IAM role can only read the demo partition and update the demo counter.

export const handler = handle(async (event: Event) => {
  const request = parseBody(event, ChatRequest);
  if (request.photoKey) throw new HttpError(400, 'Photos are not available in the demo');
  if (!isValidTimeZone(request.timezone)) throw new HttpError(400, 'Unknown timezone');

  const response = await runChat({
    userId: DEMO_USER_ID,
    repo: getRepo(),
    model: getModel(),
    request,
    limits: config.demo,
    usageKey: 'demo',
  });
  return json(200, response);
});
