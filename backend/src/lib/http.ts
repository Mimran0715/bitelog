import type { APIGatewayProxyEventV2, APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import type { z } from 'zod';

// Small helpers shared by every handler: JSON responses, body validation,
// and reading the user id from the token API Gateway already verified.

export type Event = APIGatewayProxyEventV2 | APIGatewayProxyEventV2WithJWTAuthorizer;
export type Result = APIGatewayProxyResultV2;

export const json = (statusCode: number, body: unknown): Result => ({
  statusCode,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

/** 204 responses must not have a body. */
export const noContent = (): Result => ({ statusCode: 204 });

export class HttpError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

/**
 * The Cognito user id (`sub`). API Gateway's JWT authorizer has already checked
 * the token's signature, issuer, audience and expiry before the Lambda runs,
 * so the handler only reads the claim. The user never comes from the URL.
 */
export function userIdFrom(event: Event): string {
  const sub = (event as APIGatewayProxyEventV2WithJWTAuthorizer).requestContext.authorizer?.jwt?.claims?.sub;
  if (typeof sub !== 'string' || !sub) throw new HttpError(401, 'Unauthorized');
  return sub;
}

export function parseBody<T extends z.ZodType>(event: Event, schema: T): z.infer<T> {
  let raw: unknown;
  try {
    const text = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString('utf8') : event.body;
    raw = JSON.parse(text || '{}');
  } catch {
    throw new HttpError(400, 'Body must be JSON');
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new HttpError(400, 'Invalid request', result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  }
  return result.data;
}

/** Wrap a handler so thrown HttpErrors become responses and anything else is a logged 500. */
export function handle<E extends Event>(fn: (event: E) => Promise<Result>) {
  return async (event: E): Promise<Result> => {
    try {
      return await fn(event);
    } catch (err) {
      if (err instanceof HttpError) return json(err.statusCode, { error: err.message, details: err.details });
      console.error(JSON.stringify({ msg: 'unhandled', route: event.routeKey, error: String(err), stack: (err as Error).stack }));
      return json(500, { error: 'Something went wrong' });
    }
  };
}
